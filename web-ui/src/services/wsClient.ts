import type {
    ClientWsMessage,
    ServerWsMessageType,
    ServerWsPayloadMap,
    TypedServerWsMessage,
} from "@domain/types";

export type WsConnectionStatus =
    | "disconnected"
    | "connecting"
    | "connected"
    | "reconnecting"
    | "error";

type StatusListener =
    (status: WsConnectionStatus) => void;

type MessageListener =
    (message: TypedServerWsMessage) => void;

type OutgoingMessageListener =
    (message: ClientWsMessage) => void;

type TypedMessageListener<
    TType extends ServerWsMessageType
> = (
    data: ServerWsPayloadMap[TType],
    raw: Extract<TypedServerWsMessage, { type: TType }>
) => void;

type AnyTypedMessageListener =
    (
        data: ServerWsPayloadMap[ServerWsMessageType],
        raw: TypedServerWsMessage
    ) => void;

type ExplicitPayloadMessageListener<TData> =
    (
        data: TData,
        raw: TypedServerWsMessage
    ) => void;

const WS_DEBUG = false;

const HEARTBEAT_INTERVAL_MS = 5000;
const HEARTBEAT_TIMEOUT_MS = 15000;

class WsClient {
    private socket: WebSocket | null = null;
    private status: WsConnectionStatus = "disconnected";

    private statusListeners =
        new Set<StatusListener>();

    private messageListeners =
        new Set<MessageListener>();

    private outgoingMessageListeners =
        new Set<OutgoingMessageListener>();

    private typedListeners =
        new Map<string, Set<AnyTypedMessageListener>>();

    /*
     * Sticky locomotive runtime cache.
     *
     * The backend sends locoState messages immediately after a WebSocket
     * connection is accepted. During a full browser refresh those messages
     * can arrive before the LocoPanel has mounted and registered its typed
     * listener.
     *
     * WebSocket messages are transient by nature, therefore without this cache
     * an authoritative desktop snapshot can be received correctly and still be
     * lost by the UI.
     *
     * Cache the latest state by DCC address at the transport boundary. A newly
     * registered locoState listener receives the current cached states once,
     * then continues to receive normal live events.
     */
    private readonly latestLocoStates =
        new Map<number, ServerWsPayloadMap["locoState"]>();

    /*
     * Sticky sensor runtime cache.
     *
     * Sensor events are safety-critical for Movement/automation. A sensor
     * snapshot or edge may arrive before a consumer mounts, so keep the latest
     * authoritative state at the WebSocket transport boundary and replay it to
     * late subscribers.
     */
    private readonly latestSensorStates =
        new Map<number, boolean>();

    /*
     * Sticky command-center status cache.
     *
     * The ESP32 sends commandCenterInfo immediately when a WebSocket client
     * connects. During an F5/full reload React providers can subscribe a few
     * milliseconds later, which used to lose the authoritative alive=true
     * snapshot and leave the UI showing the command center as disconnected.
     */
    private latestCommandCenterInfo:
        ServerWsPayloadMap["commandCenterInfo"] | null = null;

    private latestDccExStatus:
        ServerWsPayloadMap["dccExStatus"] | null = null;

    private reconnectTimer: number | null = null;
    private heartbeatTimer: number | null = null;

    private manuallyClosed = false;

    private reconnectAttempts = 0;
    private readonly reconnectDelayMs = 3000;
    private readonly maxReconnectDelayMs = 10000;

    private lastMessageAt = 0;

    private url = "";

    public connect(url?: string) {
        if (url) {
            this.url = url;
        }

        if (!this.url) {
            console.error("WebSocket URL is missing.");
            return;
        }

        if (
            this.socket &&
            (
                this.socket.readyState === WebSocket.OPEN ||
                this.socket.readyState === WebSocket.CONNECTING
            )
        ) {
            return;
        }

        this.clearReconnectTimer();
        this.stopHeartbeat();

        this.manuallyClosed = false;

        this.setStatus(
            this.reconnectAttempts > 0
                ? "reconnecting"
                : "connecting"
        );

        const socket = new WebSocket(this.url);

        this.socket = socket;

        socket.onopen = () => {
            if (this.socket !== socket) {
                return;
            }

            this.reconnectAttempts = 0;
            this.lastMessageAt = Date.now();

            this.setStatus("connected");
            this.startHeartbeat();

            if (WS_DEBUG) {
                console.info("[WS] connected");
            }
        };

        socket.onmessage = event => {
            if (this.socket !== socket) {
                return;
            }

            this.lastMessageAt = Date.now();

            try {
                const message =
                    JSON.parse(event.data) as TypedServerWsMessage;

                if (message.type === "heartbeatAck") {
                    if (WS_DEBUG) {
                        console.debug("[WS] heartbeat response");
                    }

                    return;
                }

                /*
                 * Capture loco state BEFORE notifying any UI listener.
                 *
                 * This is deliberately owned by WsClient rather than a panel:
                 * panels may mount/unmount, two throttle panels may exist at
                 * once, and the server snapshot may arrive before either one
                 * subscribes.
                 */
                if (message.type === "commandCenterInfo") {
                    if (!message.data.alive) this.clearSpeedSteps();
                    this.latestCommandCenterInfo =
                        message.data;
                }

                if (message.type === "dccExStatus") {
                    this.latestDccExStatus =
                        message.data;
                }

                if (message.type === "locoState") {
                    const address =
                        message.data.loco?.address;

                    if (
                        Number.isInteger(address) &&
                        address > 0
                    ) {
                        this.latestLocoStates.set(
                            address,
                            message.data
                        );
                    }
                }

                if (message.type === "sensorChanged") {
                    const address =
                        Number(
                            message.data.address
                        );

                    if (
                        Number.isInteger(address) &&
                        address > 0 &&
                        address <= 65535
                    ) {
                        this.latestSensorStates.set(
                            address,
                            Boolean(
                                message.data.on
                            )
                        );
                    }
                }

                if (message.type === "sensorSnapshot") {
                    // Authoritative replacement, not a merge: entries omitted
                    // from the snapshot are UNKNOWN (never implicitly FREE).
                    this.latestSensorStates.clear();
                    for (
                        const [
                            baseAddress,
                            activeBits,
                            knownBits,
                        ] of message.data.groups
                    ) {
                        for (
                            let offset = 0;
                            offset < 16;
                            offset += 1
                        ) {
                            const bit =
                                1 << offset;

                            if (
                                (
                                    knownBits &
                                    bit
                                ) ===
                                0
                            ) {
                                continue;
                            }

                            const address =
                                baseAddress +
                                offset;

                            if (
                                address < 1 ||
                                address > 65535
                            ) {
                                continue;
                            }

                            this.latestSensorStates.set(
                                address,
                                (
                                    activeBits &
                                    bit
                                ) !==
                                    0
                            );
                        }
                    }
                }

                this.messageListeners.forEach(listener =>
                    listener(message)
                );

                const typed =
                    this.typedListeners.get(message.type);

                if (typed) {
                    typed.forEach(listener =>
                        listener(
                            message.data as ServerWsPayloadMap[ServerWsMessageType],
                            message
                        )
                    );
                }
            } catch (error) {
                console.error(
                    "Invalid WebSocket message:",
                    event.data,
                    error
                );
            }
        };

        socket.onclose = event => {
            if (this.socket !== socket) {
                return;
            }

            if (WS_DEBUG) {
                console.warn(
                    "[WS] disconnected",
                    event.code,
                    event.reason
                );
            }

            this.handleConnectionLost(socket);
        };

        socket.onerror = event => {
            if (this.socket !== socket) {
                return;
            }

            if (WS_DEBUG) {
                console.warn(
                    "[WS] socket error",
                    event
                );
            }

            this.handleConnectionLost(socket);
        };
    }

    public disconnect() {
        this.manuallyClosed = true;

        this.clearReconnectTimer();
        this.stopHeartbeat();

        const socket = this.socket;

        this.socket = null;

        if (socket) {
            socket.onopen = null;
            socket.onmessage = null;
            socket.onclose = null;
            socket.onerror = null;

            try {
                socket.close();
            } catch {
                // Nincs további teendő.
            }
        }

        this.setStatus("disconnected");
    }

    public isConnected(): boolean {
        return (
            this.status === "connected" &&
            this.socket?.readyState === WebSocket.OPEN
        );
    }

    public getStatus(): WsConnectionStatus {
        return this.status;
    }

    /**
     * Copy the latest authoritative sensor feedback. Addresses absent from
     * this map are UNKNOWN, never implicitly FREE. The transport cache is
     * invalidated on disconnect and on an authoritative sensorSnapshot.
     */
    public getSensorStatesSnapshot(): ReadonlyMap<number, boolean> {
        return new Map(this.latestSensorStates);
    }

    public getLatestLocoState(
        address: number
    ): ServerWsPayloadMap["locoState"]["loco"] | null {
        const data =
            this.latestLocoStates.get(
                address
            );

        return data?.loco ?? null;
    }

    public send(message: ClientWsMessage): boolean {
        const socket = this.socket;

        if (
            !socket ||
            socket.readyState !== WebSocket.OPEN
        ) {
            console.warn(
                "WebSocket is not connected, message was not sent",
                message
            );

            if (
                this.status === "connected" &&
                !this.manuallyClosed
            ) {
                if (socket) {
                    this.handleConnectionLost(socket);
                } else {
                    this.setStatus("reconnecting");
                    this.scheduleReconnect();
                }
            }

            return false;
        }

        try {
            socket.send(JSON.stringify(message));

            this.outgoingMessageListeners.forEach(listener =>
                listener(message)
            );

            return true;
        } catch (error) {
            console.warn(
                "WebSocket send failed",
                error
            );

            this.handleConnectionLost(socket);

            return false;
        }
    }

    public subscribeStatus(
        listener: StatusListener
    ): () => void {
        this.statusListeners.add(listener);

        listener(this.status);

        return () => {
            this.statusListeners.delete(listener);
        };
    }

    public subscribeMessages(
        listener: MessageListener
    ): () => void {
        this.messageListeners.add(listener);

        return () => {
            this.messageListeners.delete(listener);
        };
    }

    public subscribeOutgoingMessages(
        listener: OutgoingMessageListener
    ): () => void {
        this.outgoingMessageListeners.add(listener);

        return () => {
            this.outgoingMessageListeners.delete(listener);
        };
    }

    public on<TType extends ServerWsMessageType>(
        type: TType,
        listener: TypedMessageListener<TType>
    ): () => void;

    public on<TData>(
        type: ServerWsMessageType,
        listener: ExplicitPayloadMessageListener<TData>
    ): () => void;

    public on(
        type: ServerWsMessageType,
        listener: AnyTypedMessageListener
    ): () => void {
        const listeners =
            this.typedListeners.get(type) ??
            new Set<AnyTypedMessageListener>();

        listeners.add(
            listener as AnyTypedMessageListener
        );

        this.typedListeners.set(
            type,
            listeners
        );

        if (
            type === "commandCenterInfo" &&
            this.latestCommandCenterInfo
        ) {
            const data =
                this.latestCommandCenterInfo;

            const raw = {
                type: "commandCenterInfo",
                data,
            } as TypedServerWsMessage;

            listener(
                data as ServerWsPayloadMap[ServerWsMessageType],
                raw
            );
        }

        if (
            type === "dccExStatus" &&
            this.latestDccExStatus
        ) {
            const data =
                this.latestDccExStatus;

            const raw = {
                type: "dccExStatus",
                data,
            } as TypedServerWsMessage;

            listener(
                data as ServerWsPayloadMap[ServerWsMessageType],
                raw
            );
        }

        /*
         * locoState is sticky.
         *
         * Replay the authoritative states already received during WebSocket
         * startup so a panel created after the server snapshot cannot start
         * with speed/direction/functions reset to defaults.
         */
        if (type === "locoState") {
            for (const data of this.latestLocoStates.values()) {
                const raw = {
                    type: "locoState",
                    data,
                } as TypedServerWsMessage;

                listener(
                    data as ServerWsPayloadMap[ServerWsMessageType],
                    raw
                );
            }
        }

        if (type === "sensorChanged") {
            for (
                const [
                    address,
                    on,
                ] of this.latestSensorStates
            ) {
                const data:
                    ServerWsPayloadMap["sensorChanged"] = {
                        address,
                        on,
                    };

                const raw = {
                    type:
                        "sensorChanged",
                    data,
                } as TypedServerWsMessage;

                listener(
                    data as ServerWsPayloadMap[ServerWsMessageType],
                    raw
                );
            }
        }

        if (
            type ===
                "sensorSnapshot" &&
            this.latestSensorStates.size >
                0
        ) {
            const grouped =
                new Map<
                    number,
                    {
                        activeBits: number;
                        knownBits: number;
                    }
                >();

            for (
                const [
                    address,
                    on,
                ] of this.latestSensorStates
            ) {
                const baseAddress =
                    Math.floor(
                        address /
                            16
                    ) *
                    16;

                const offset =
                    address -
                    baseAddress;

                const group =
                    grouped.get(
                        baseAddress
                    ) ?? {
                        activeBits:
                            0,
                        knownBits:
                            0,
                    };

                const bit =
                    1 << offset;

                group.knownBits |=
                    bit;

                if (on) {
                    group.activeBits |=
                        bit;
                }

                grouped.set(
                    baseAddress,
                    group
                );
            }

            const data:
                ServerWsPayloadMap["sensorSnapshot"] = {
                    groups:
                        [
                            ...grouped.entries(),
                        ]
                            .sort(
                                (
                                    [left],
                                    [right]
                                ) =>
                                    left -
                                    right
                            )
                            .map(
                                (
                                    [
                                        baseAddress,
                                        group,
                                    ]
                                ) => [
                                    baseAddress,
                                    group.activeBits,
                                    group.knownBits,
                                ]
                            ),
                };

            const raw = {
                type:
                    "sensorSnapshot",
                data,
            } as TypedServerWsMessage;

            listener(
                data as ServerWsPayloadMap[ServerWsMessageType],
                raw
            );
        }

        return () => {
            const current =
                this.typedListeners.get(type);

            if (!current) {
                return;
            }

            current.delete(
                listener as AnyTypedMessageListener
            );

            if (current.size === 0) {
                this.typedListeners.delete(type);
            }
        };
    }

    private clearSpeedSteps() {
        for (const [address, data] of this.latestLocoStates) {
            if (data.loco.speedSteps != null) {
                this.latestLocoStates.set(address, {
                    ...data, loco: { ...data.loco, speedSteps: null }
                });
            }
        }
    }

    private setStatus(
        status: WsConnectionStatus
    ) {
        if (this.status === status) {
            return;
        }

        this.status = status;
        if (status !== "connected") this.clearSpeedSteps();

        if (WS_DEBUG) {
            console.info(
                "[WS] status:",
                status
            );
        }

        this.statusListeners.forEach(listener =>
            listener(status)
        );
    }

    private startHeartbeat() {
        this.stopHeartbeat();

        this.sendHeartbeat();

        this.heartbeatTimer =
            window.setInterval(() => {
                const socket = this.socket;

                if (
                    !socket ||
                    socket.readyState !== WebSocket.OPEN
                ) {
                    return;
                }

                const elapsed =
                    Date.now() - this.lastMessageAt;

                if (
                    elapsed >= HEARTBEAT_TIMEOUT_MS
                ) {
                    if (WS_DEBUG) {
                        console.warn(
                            `[WS] heartbeat timeout after ${elapsed} ms`
                        );
                    }

                    this.handleConnectionLost(socket);

                    return;
                }

                this.sendHeartbeat();
            }, HEARTBEAT_INTERVAL_MS);
    }

    private stopHeartbeat() {
        if (this.heartbeatTimer !== null) {
            window.clearInterval(
                this.heartbeatTimer
            );

            this.heartbeatTimer = null;
        }
    }

    private sendHeartbeat() {
        const socket = this.socket;

        if (
            !socket ||
            socket.readyState !== WebSocket.OPEN
        ) {
            return;
        }

        const heartbeatMessage: ClientWsMessage = {
            type: "heartbeat",
            data: {},
        };

        try {
            socket.send(
                JSON.stringify(heartbeatMessage)
            );

            if (WS_DEBUG) {
                console.debug(
                    "[WS] heartbeat sent"
                );
            }
        } catch (error) {
            if (WS_DEBUG) {
                console.warn(
                    "[WS] heartbeat send failed",
                    error
                );
            }

            this.handleConnectionLost(socket);
        }
    }

    private handleConnectionLost(
        socket: WebSocket
    ) {
        if (this.socket !== socket) {
            return;
        }

        this.stopHeartbeat();

        /*
         * Never carry stale sensor FREE/OCCUPIED state across a broken
         * connection. A fresh snapshot/live edge will repopulate this cache.
         */
        this.latestSensorStates.clear();
        this.latestCommandCenterInfo = null;
        this.latestDccExStatus = null;

        this.socket = null;

        socket.onopen = null;
        socket.onmessage = null;
        socket.onclose = null;
        socket.onerror = null;

        try {
            if (
                socket.readyState === WebSocket.OPEN ||
                socket.readyState === WebSocket.CONNECTING
            ) {
                socket.close();
            }
        } catch {
            // A kapcsolat már halott lehet.
        }

        if (this.manuallyClosed) {
            this.setStatus("disconnected");
            return;
        }

        this.setStatus("reconnecting");
        this.scheduleReconnect();
    }

    private scheduleReconnect() {
        if (this.manuallyClosed) {
            return;
        }

        if (this.reconnectTimer !== null) {
            return;
        }

        this.reconnectAttempts++;

        const delay = Math.min(
            this.reconnectDelayMs *
            this.reconnectAttempts,
            this.maxReconnectDelayMs
        );

        if (WS_DEBUG) {
            console.info(
                `[WS] reconnect in ${delay} ms`
            );
        }

        this.reconnectTimer =
            window.setTimeout(() => {
                this.reconnectTimer = null;

                if (this.manuallyClosed) {
                    return;
                }

                this.connect();
            }, delay);
    }

    private clearReconnectTimer() {
        if (
            this.reconnectTimer !== null
        ) {
            window.clearTimeout(
                this.reconnectTimer
            );

            this.reconnectTimer = null;
        }
    }

    public restartConnection(): void {
        this.manuallyClosed = false;

        this.clearReconnectTimer();
        this.stopHeartbeat();

        const socket = this.socket;
        this.socket = null;

        if (socket) {
            socket.onopen = null;
            socket.onmessage = null;
            socket.onclose = null;
            socket.onerror = null;

            try {
                socket.close();
            } catch {
                // ignore
            }
        }

        this.setStatus("reconnecting");

        this.reconnectAttempts = 0;
        this.scheduleReconnect();
    }
}

export const wsClient = new WsClient();
