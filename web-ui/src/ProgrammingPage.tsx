import { BitEditor, CvValueFormats } from "./components/programming/CvByteEditor";
import { useTranslation } from "react-i18next";
import i18next from "i18next";
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Divider,
  Group,
  Loader,
  Modal,
  NumberInput,
  SimpleGrid,
  Stack,
  Switch,
  Tabs,
  Text,
  ThemeIcon,
  Title,
} from "@mantine/core";
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconCheck,
  IconDeviceFloppy,
  IconHelpCircle,
  IconRefresh,
  IconTool,
  IconTrain,
} from "@tabler/icons-react";
import {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  getCommandCenterInfo,
  type CommandCenterInfo,
} from "@/api/commandCenterInfo";
import { getLocos } from "@/api/domainApi";
import { CvHelpPanel } from "@/components/programming/CvHelpPanel";
import { DecoderInfo, useDecoderTarget } from "@/components/programming/DecoderInfo";
import { protectedCv, writeContext } from "@/domain/decoderIdentity";
import DecoderProfileTab from "@/components/programming/DecoderProfileTab";
import LocoPanel from "@/layout/LocoPanel";
import { wsApi } from "@/services/wsApi";
import { wsClient } from "@/services/wsClient";
import type { WsConnectionStatus } from "@/services/wsClient";
import type {
  Loco,
  ProgrammingCommandAction,
  ProgrammingResponsePayload,
  WsPowerInfoPayload,
} from "@domain/types";

type Props = {
  onBack: () => void;
  status: WsConnectionStatus;
};

type NumberValue = string | number;
type ReadStatus = "idle" | "reading" | "ok" | "nok";

type ProgrammingPowerInfo = WsPowerInfoPayload & {
  programmingJoined?: boolean;
};

function numberValue(value: NumberValue): number {
  return typeof value === "number"
    ? value
    : Number.parseInt(value, 10);
}

function ProgrammingResult({
  result,
}: {
  result: ProgrammingResponsePayload | null;
}) {
  useTranslation();
  if (!result) {
    return null;
  }

  return (
    <Alert
      color={result.ok ? "teal" : "red"}
      icon={
        result.ok
          ? <IconCheck size={18} />
          : <IconAlertTriangle size={18} />
      }
    >
      {!result.ok && <Text size="sm" fw={700} c="red">NOK</Text>}
      <Text size="sm" fw={600}>
        {result.message ?? (result.ok ? i18next.t("ui.commandCompleted") : i18next.t("ui.commandFailed"))}
      </Text>

      {result.ok && typeof result.value === "number" && result.value >= 0 && (
        <Text size="sm"> {i18next.t("ui.returnedValue")} <strong>{result.value}</strong>
        </Text>
      )}

      {result.raw && (
        <Text size="xs" c="dimmed" ff="monospace" mt={4}>
          {result.raw}
        </Text>
      )}
    </Alert>
  );
}

function ProgrammingUnsupported({
  info,
  onBack,
}: {
  info: CommandCenterInfo;
  onBack: () => void;
}) {
  useTranslation();
  return (
    <Stack gap="lg">
      <Button
        variant="subtle"
        color="gray"
        leftSection={<IconArrowLeft size={18} />}
        onClick={onBack}
        style={{ alignSelf: "flex-start" }}
      > {i18next.t("ui.backToHome")} </Button>

      <Group gap="sm" wrap="nowrap">
        <ThemeIcon size={42} radius="md" variant="light" color="orange">
          <IconTool size={24} />
        </ThemeIcon>

        <div>
          <Title order={3}>{i18next.t("ui.decoderProgramming")}</Title>
          <Text size="sm" c="dimmed">{info.name}</Text>
        </div>
      </Group>

      <Alert
        color="blue"
        icon={<IconAlertTriangle size={18} />}
        title={i18next.t("ui.programmingIsNotAvailableInTheFirmware", { value1: info.name })}
      > {i18next.t("ui.theCurrentDccexpresshubProgrammingScreenUsesDccExServiceMode")} </Alert>
    </Stack>
  );
}

function DccExProgrammingPage({
  onBack,
  status,
  pomRead,
}: Props & { pomRead: boolean }) {
  useTranslation();
  const [busy, setBusy] = useState(false);
  const [result, setResult] =
    useState<ProgrammingResponsePayload | null>(null);
  const [powerInfo, setPowerInfo] =
    useState<ProgrammingPowerInfo | null>(null);

  const [locoAddress, setLocoAddress] = useState<NumberValue>(3);
  const [cv, setCv] = useState<NumberValue>(1);
  const [cvValue, setCvValue] = useState<NumberValue>(0);
  const [dccReadStatus, setDccReadStatus] = useState<Record<"address" | "locomotive" | "accessory", ReadStatus>>({
    address: "idle", locomotive: "idle", accessory: "idle",
  });
  const [pom, setPom] = useState(false);
  const manual = useDecoderTarget(pom ? "pom:" + locoAddress : "prog", status !== "connected");
  const readOnly = !!protectedCv(numberValue(cv), manual.decoder);

  const [quickTestAddress, setQuickTestAddress] = useState<NumberValue>(3);
  const [quickControlOpened, setQuickControlOpened] = useState(false);
  const [quickControlLoco, setQuickControlLoco] = useState<Loco | null>(null);
  const [quickControlLoading, setQuickControlLoading] = useState(false);
  const [quickControlError, setQuickControlError] = useState("");

  const [accessoryCv, setAccessoryCv] = useState<NumberValue>(1);
  const [accessoryCvValue, setAccessoryCvValue] = useState<NumberValue>(0);
  const [accessoryAddress, setAccessoryAddress] = useState<NumberValue>(1);

  const [digiSwitchAddress, setDigiSwitchAddress] = useState<NumberValue>(1);
  const [digiSignalAddress, setDigiSignalAddress] = useState<NumberValue>(1);

  useEffect(() => {
    const unsubscribe = wsClient.on("powerInfo", payload => {
      setPowerInfo(payload as ProgrammingPowerInfo);
    });

    return unsubscribe;
  }, []);

  const run = async (
    action: ProgrammingCommandAction,
    values: {
      address?: number;
      cv?: number;
      value?: number;
      active?: boolean;
    },
    confirmText?: string,
    valueTarget?: "locomotive" | "accessory",
  ) => {
    const locoWrite = (action === "writeCv" || action === "pomWriteCv") && valueTarget !== "accessory";
    if (locoWrite && protectedCv(values.cv!, manual.decoder)) return;
    if (confirmText && !window.confirm(confirmText)) {
      return;
    }

    const restoreJoinAfterProgramming =
      (powerInfo?.programmingJoined ?? false) &&
      (
        action === "readAddress" ||
        action === "writeAddress" ||
        action === "readCv" ||
        action === "writeCv"
      );

    const readTarget = action === "readAddress"
      ? "address"
      : action === "readCv" || action === "pomReadCv" ? valueTarget : undefined;
    if (readTarget) {
      setDccReadStatus(current => ({ ...current, [readTarget]: "reading" }));
      if (readTarget === "address") {
        setLocoAddress("");
        setQuickTestAddress("");
      } else if (readTarget === "locomotive") {
        setCvValue("");
      } else {
        setAccessoryCvValue("");
      }
    }

    setBusy(true);
    setResult(null);

    try {
      const requestId =
        `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

      const response = await wsApi.programmingRequest(
        requestId,
        action,
        locoWrite ? {...values, ...writeContext(manual.decoder)} :
          action === "writeCv" && valueTarget === "accessory" ? {...values, accessory:true} : values,
      );

      const readValueValid = response.ok &&
        typeof response.value === "number" &&
        Number.isInteger(response.value) &&
        (readTarget === "address"
          ? response.value >= 1 && response.value <= 10239
          : response.value >= 0 && response.value <= 255);
      if (readTarget) {
        setDccReadStatus(current => ({
          ...current, [readTarget]: readValueValid ? "ok" : "nok",
        }));
      }
      setResult(readTarget && !readValueValid && response.ok
        ? { ...response, ok: false, message: "NOK — invalid or missing programming read value." }
        : response);

      // DCC-EX service-track writes acknowledge the requested CV, but
      // follow them with an independent read to detect ACK/decoder failures.
      // Never report a successful write if the decoder still holds the old value.
      if (action === "writeCv" && response.ok) {
        const requestedCv = values.cv;
        const requestedValue = values.value;
        if (requestedCv !== undefined && requestedValue !== undefined) {
          try {
            const verify = await wsApi.programmingRequest(
              `${requestId}-verify`, "readCv", { cv: requestedCv },
              30000,
            );
            const verified = verify.ok && verify.value === requestedValue;
            setResult({
              ...response,
              ok: verified,
              message: verified
                ? `CV${requestedCv} = ${requestedValue} written and independently read back.`
                : `CV${requestedCv} write NOT verified: requested ${requestedValue}, read back ${verify.ok ? String(verify.value) : "failed"}. Write reply: ${response.raw ?? "n/a"}. Read reply: ${verify.raw ?? verify.message ?? "n/a"}.`,
              ...(verify.raw !== undefined
                ? { raw: verify.raw }
                : response.raw !== undefined
                  ? { raw: response.raw }
                  : {}),
              ...(verify.ok && verify.value !== undefined
                ? { value: verify.value }
                : {}),
            });
            if (verified) setCvValue(requestedValue);
          } catch (verifyError) {
            setResult({
              ...response,
              ok: false,
              message: `CV${requestedCv} write acknowledged but independent read-back failed: ${verifyError instanceof Error ? verifyError.message : String(verifyError)}. Write reply: ${response.raw ?? "n/a"}.`,
            });
          }
          return;
        }
      }

      const readValue = response.value;
      if (readTarget && readValueValid && typeof readValue === "number") {
        if (action === "readAddress") {
          setLocoAddress(readValue);
          setQuickTestAddress(readValue);
        }

        if ((action === "readCv" || action === "pomReadCv") && valueTarget === "locomotive") {
          manual.receive(values.cv!, readValue);
          setCvValue(readValue);
        }

        if (action === "readCv" && valueTarget === "accessory") {
          setAccessoryCvValue(readValue);
        }
      }
    } catch (error) {
      if (readTarget) {
        setDccReadStatus(current => ({ ...current, [readTarget]: "nok" }));
      }
      setResult({
        requestId: "local",
        action,
        ok: false,
        message:
          error instanceof Error
            ? error.message
            : "Programming request failed.",
      });
    } finally {
      if (
        restoreJoinAfterProgramming
      ) {
        const joinedAgain =
          wsApi.writeDccExDirectCommand("<1 JOIN>");

        if (joinedAgain) {
          setPowerInfo(current =>
            current
              ? {
                  ...current,
                  programmingJoined: true,
                  programmingModeActive: true,
                  trackVoltageOn: true,
                }
              : current,
          );
        }
      }

      setBusy(false);
    }
  };

  const sendTrackPower = (
    target: "MAIN" | "PROG",
    on: boolean,
  ): void => {
    const command = `<${on ? 1 : 0} ${target}>`;
    const sent = wsApi.writeDccExDirectCommand(command);

    if (!sent) {
      setResult({
        requestId: "local",
        action: "readAddress",
        ok: false,
        message: `${target} power command could not be sent.`,
      });

      return;
    }

    setPowerInfo(current => {
      if (!current) {
        return current;
      }

      if (target === "MAIN") {
        return {
          ...current,
          trackVoltageOn: on,
          trackVoltageOff: !on,
        };
      }

      return {
        ...current,
        programmingModeActive: on,
        ...(on
          ? {}
          : {
              programmingJoined: false,
            }),
      };
    });

  };

  const sendJoin = (joined: boolean): void => {
    const command = joined
      ? "<1 JOIN>"
      : "<1 PROG>";

    const sent = wsApi.writeDccExDirectCommand(command);

    if (!sent) {
      setResult({
        requestId: "local",
        action: "readAddress",
        ok: false,
        message: "DCC-EX command could not be sent.",
      });

      return;
    }

    setPowerInfo(current =>
      current
        ? {
            ...current,
            programmingJoined: joined,
            programmingModeActive: true,
            ...(joined ? { trackVoltageOn: true } : {}),
          }
        : current,
    );

  };

  const openQuickControl = async (): Promise<void> => {
    const address = numberValue(quickTestAddress);

    if (
      !Number.isFinite(address) ||
      address < 1 ||
      address > 10239
    ) {
      setQuickControlError("Invalid locomotive address.");
      return;
    }

    setQuickControlLoading(true);
    setQuickControlError("");

    try {
      const locos = await getLocos();
      const knownLoco =
        locos.find(loco => loco.address === address);

      const loco: Loco =
        knownLoco ?? {
          id: `quick-control-${address}`,
          name: `Unknown locomotive #${address}`,
          address,
          maxSpeed: 126,
          invert: false,
          length: 0,
          functions: [],
        };

      setQuickControlLoco(loco);
      setQuickControlOpened(true);
    } catch (error) {
      setQuickControlError(
        error instanceof Error
          ? error.message
          : "Could not load locomotive data.",
      );
    } finally {
      setQuickControlLoading(false);
    }
  };

  const disconnected = status !== "connected";
  const mainOn = powerInfo?.trackVoltageOn ?? false;
  const progOn = powerInfo?.programmingModeActive ?? false;
  const joined = powerInfo?.programmingJoined ?? false;
  const locoCv = numberValue(cv);
  const locoValue = numberValue(cvValue);
  const accCv = numberValue(accessoryCv);
  const accValue = numberValue(accessoryCvValue);

  const safeLocoValue = Number.isFinite(locoValue) ? locoValue : null;
  const safeAccValue = Number.isFinite(accValue) ? accValue : null;

  return (
    <Stack gap="lg">
      <Group justify="space-between">
        <Button
          variant="subtle"
          color="gray"
          leftSection={<IconArrowLeft size={18} />}
          onClick={onBack}
        > {i18next.t("ui.backToHome")} </Button>

        <Badge
          color={disconnected ? "red" : "teal"}
          variant={disconnected ? "filled" : "light"}
        >
          {disconnected ? i18next.t("ui.offline2") : i18next.t("ui.connected2")}
        </Badge>
      </Group>

      <Group gap="sm" wrap="nowrap">
        <ThemeIcon size={42} radius="md" variant="light" color="orange">
          <IconTool size={24} />
        </ThemeIcon>

        <div>
          <Title order={3}>{i18next.t("ui.decoderProgramming")}</Title>
          <Text size="sm" c="dimmed"> {i18next.t("ui.locomotiveAccessoryAndDigitoolsSetup")} </Text>
        </div>
      </Group>

      <fieldset
        style={{
          border: 0,
          padding: 0,
          margin: 0,
          minWidth: 0,
        }}
      >
      <Card withBorder radius={5} p="lg">
        <Stack gap="md">
          <Group justify="space-between" align="center">
            <div>
              <Title order={4}>Programming track power</Title>
              <Text size="sm" c="dimmed">
                Live DCC-EX MAIN / PROG / JOIN state
              </Text>
            </div>

            <Badge
              size="lg"
              color={joined ? "blue" : "gray"}
              variant={joined ? "filled" : "light"}
            >
              {joined ? "JOINED / TEST" : "SERVICE MODE"}
            </Badge>
          </Group>

          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            <Card withBorder radius="sm" p="sm">
              <Text size="xs" c="dimmed" fw={700}>MAIN</Text>
              <Badge
                mt={6}
                color={disconnected ? "gray" : mainOn ? "teal" : "red"}
                variant="filled"
              >
                {disconnected ? "UNKNOWN" : mainOn ? "ON" : "OFF"}
              </Badge>
            </Card>

            <Card withBorder radius="sm" p="sm">
              <Text size="xs" c="dimmed" fw={700}>PROG</Text>
              <Badge
                mt={6}
                color={disconnected ? "gray" : progOn ? "teal" : "red"}
                variant="filled"
              >
                {disconnected ? "UNKNOWN" : progOn ? "ON" : "OFF"}
              </Badge>
            </Card>

            <Card withBorder radius="sm" p="sm">
              <Text size="xs" c="dimmed" fw={700}>JOIN</Text>
              <Badge
                mt={6}
                color={disconnected ? "gray" : joined ? "lime" : "gray"}
                variant={joined ? "filled" : "light"}
              >
                {disconnected ? "UNKNOWN" : joined ? "ON" : "OFF"}
              </Badge>
            </Card>
          </SimpleGrid>

          <Divider label="Track power" labelPosition="center" />

          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <Card withBorder radius="sm" p="sm">
              <Stack gap="xs">
                <Group justify="space-between">
                  <Text fw={700} size="sm">MAIN POWER</Text>
                  <Badge
                    color={mainOn ? "teal" : "red"}
                    variant="light"
                  >
                    {mainOn ? "ON" : "OFF"}
                  </Badge>
                </Group>

                <SimpleGrid cols={2}>
                  <Button
                    color={mainOn ? "lime" : "dark"}
                    variant="filled"
                    disabled={busy || disconnected}
                    onClick={() => sendTrackPower("MAIN", true)}
                  >
                    ON
                  </Button>

                  <Button
                    color={!mainOn ? "red" : "dark"}
                    variant="filled"
                    disabled={busy || disconnected}
                    onClick={() => sendTrackPower("MAIN", false)}
                  >
                    OFF
                  </Button>
                </SimpleGrid>
              </Stack>
            </Card>

            <Card withBorder radius="sm" p="sm">
              <Stack gap="xs">
                <Group justify="space-between">
                  <Text fw={700} size="sm">PROG POWER</Text>
                  <Badge
                    color={progOn ? "teal" : "red"}
                    variant="light"
                  >
                    {progOn ? "ON" : "OFF"}
                  </Badge>
                </Group>

                <SimpleGrid cols={2}>
                  <Button
                    color={progOn ? "lime" : "dark"}
                    variant="filled"
                    disabled={busy || disconnected}
                    onClick={() => sendTrackPower("PROG", true)}
                  >
                    ON
                  </Button>

                  <Button
                    color={!progOn ? "red" : "dark"}
                    variant="filled"
                    disabled={busy || disconnected}
                    onClick={() => sendTrackPower("PROG", false)}
                  >
                    OFF
                  </Button>
                </SimpleGrid>
              </Stack>
            </Card>
          </SimpleGrid>

          <Divider label="Programming mode" labelPosition="center" />

          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <Button
              color={joined ? "lime" : "dark"}
              variant="filled"
              disabled={busy || disconnected}
              onClick={() => sendJoin(true)}
            >
              JOIN / TEST TRACK
            </Button>

            <Button
              color={!joined ? "blue" : "dark"}
              variant="filled"
              disabled={busy || disconnected}
              onClick={() => sendJoin(false)}
            >
              RETURN TO PROG
            </Button>
          </SimpleGrid>

          <Text size="xs" c="dimmed">
            JOIN sends MAIN DCC to the isolated programming output so speed, lights and sound functions can be tested. RETURN TO PROG sends &lt;1 PROG&gt; and restores normal service-mode programming.
          </Text>

          <Divider label="Quick control" labelPosition="center" />

          <Card withBorder radius="sm" p="md">
            <Stack gap="sm">
              <Group justify="space-between" align="center">
                <div>
                  <Text fw={700}>Locomotive quick control</Text>
                  <Text size="xs" c="dimmed">
                    Opens the full locomotive controller for the address below.
                  </Text>
                </div>

                <Badge
                  color={joined ? "lime" : "gray"}
                  variant={joined ? "filled" : "light"}
                >
                  {joined ? "READY" : "JOIN REQUIRED"}
                </Badge>
              </Group>

              <Group align="end" grow>
                <NumberInput
                  label="Locomotive"
                  description="address"
                  value={quickTestAddress}
                  onChange={setQuickTestAddress}
                  min={1}
                  max={10239}
                  allowDecimal={false}
                  disabled={busy || disconnected}
                />

                <Button
                  color="blue"
                  variant="filled"
                  loading={quickControlLoading}
                  disabled={busy || disconnected || !joined}
                  onClick={() => void openQuickControl()}
                >
                  OPEN QUICK CONTROL
                </Button>
              </Group>

              {quickControlError && (
                <Alert color="red" py="xs">
                  {quickControlError}
                </Alert>
              )}
            </Stack>
          </Card>
        </Stack>
      </Card>

      <Modal
        opened={quickControlOpened}
        onClose={() => setQuickControlOpened(false)}
        title={
          quickControlLoco
            ? `Quick control · #${quickControlLoco.address} ${quickControlLoco.name}`
            : "Quick control"
        }
        size="xl"
        centered
        keepMounted={false}
      >
        {quickControlLoco && (
          <Box h={620}>
            <LocoPanel
              locos={[quickControlLoco]}
              selectedLocoStorageKey={`dcc-express.programming.quick-control.${quickControlLoco.address}`}
            />
          </Box>
        )}
      </Modal>

      {disconnected && (
        <Alert color="red" icon={<IconAlertTriangle size={18} />}> {i18next.t("ui.connectToTheDccExCommandCenterBeforeSendingProgramming")} </Alert>
      )}

      <ProgrammingResult result={result} />

      <Tabs defaultValue="locomotive" keepMounted={false}>
        <Tabs.List grow>
          <Tabs.Tab value="locomotive" leftSection={<IconTrain size={16} />}> {i18next.t("ui.locomotive")} </Tabs.Tab>
          <Tabs.Tab value="profile">Profile</Tabs.Tab>
          <Tabs.Tab value="accessory" leftSection={<IconDeviceFloppy size={16} />}> {i18next.t("ui.accessory")} </Tabs.Tab>
          <Tabs.Tab value="digitools" leftSection={<IconTool size={16} />}>
            DigiTools
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="locomotive" pt="md">
          <Stack gap="md">
            <Alert
              color="yellow"
              icon={<IconAlertTriangle size={18} />}
              title={i18next.t("ui.programmingTrackSafety")}
            > {i18next.t("ui.serviceModeOperationsAutomaticallyPowerTheIsolatedProgOutputFor")} </Alert>

            <Card withBorder radius={5} p="lg">
              <Stack gap="md">
                <Title order={4}>{i18next.t("ui.locomotiveAddress")}</Title>

                <NumberInput
                  label={i18next.t("ui.address")}
                  value={locoAddress}
                  onChange={value => {
                    setLocoAddress(value);
                    setDccReadStatus(current => ({ ...current, address: "idle" }));
                  }}
                  error={dccReadStatus.address === "nok" ? "NOK" : undefined}
                  placeholder={dccReadStatus.address === "reading" ? "Reading..." : undefined}
                  min={1}
                  max={10239}
                  allowDecimal={false}
                />

                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  <Button
                    variant="light"
                    leftSection={<IconRefresh size={17} />}
                    disabled={busy || disconnected}
                    onClick={() => void run("readAddress", {})}
                  > {i18next.t("ui.readAddress")} </Button>

                  <Button
                    color="orange"
                    leftSection={<IconDeviceFloppy size={17} />}
                    disabled={busy || disconnected || !Number.isInteger(numberValue(locoAddress))}
                    onClick={() =>
                      void run(
                        "writeAddress",
                        { address: numberValue(locoAddress) },
                        `Write locomotive address ${numberValue(locoAddress)}?`,
                      )
                    }
                  > {i18next.t("ui.writeAddress")} </Button>
                </SimpleGrid>
              </Stack>
            </Card>

            <Card withBorder radius={5} p="lg">
              <Stack gap="md">
                <Group justify="space-between" align="end">
                  <div>
                    <Title order={4}>{i18next.t("ui.configurationVariable")}</Title>
                    <Text size="sm" c="dimmed"> {i18next.t("ui.readOrWriteOneCvAtATime")} </Text>
                  </div>

                  <Switch
                    label={i18next.t("ui.pomMainTrack")}
                    checked={pom}
                    disabled={busy}
                    onChange={event => { setPom(event.currentTarget.checked); setCvValue(""); }}
                  />
                </Group>

                {pom && (
                  <Alert color={pomRead ? "blue" : "yellow"} icon={<IconHelpCircle size={18} />}>
                    {i18next.t("locoEditor.cvRailCom")} {i18next.t("locoEditor.cvMain")}
                  </Alert>
                )}

                <SimpleGrid cols={{ base: 1, sm: pom ? 3 : 2 }}>
                  {pom && (
                    <NumberInput
                      label={i18next.t("ui.locomotiveAddress")}
                      value={locoAddress}
                      disabled={busy}
                      onChange={value => { setLocoAddress(value); setCvValue(""); }}
                      min={1}
                      max={10239}
                      allowDecimal={false}
                    />
                  )}

                  <NumberInput
                    label="CV"
                    value={cv}
                    disabled={busy}
                    onChange={value => { setCv(value); setCvValue(""); }}
                    min={1}
                    max={1024}
                    allowDecimal={false}
                  />

                  <NumberInput
                    label={i18next.t("ui.value")}
                    value={cvValue}
                    disabled={busy}
                    readOnly={readOnly}
                    hideControls={readOnly}
                    onChange={value => {
                      setCvValue(value);
                      setDccReadStatus(current => ({ ...current, locomotive: "idle" }));
                    }}
                    error={dccReadStatus.locomotive === "nok" ? "NOK" : undefined}
                    placeholder={dccReadStatus.locomotive === "reading" ? "Reading..." : undefined}
                    min={0}
                    max={255}
                    allowDecimal={false}
                  />
                </SimpleGrid>

                <DecoderInfo decoder={manual.decoder}/>
                {safeLocoValue !== null && <>
                  <BitEditor disabled={readOnly || busy} value={safeLocoValue} onChange={setCvValue} />
                  <CvValueFormats value={safeLocoValue} />
                </>}
                <CvHelpPanel decoder={manual.decoder} cv={locoCv} value={safeLocoValue ?? 0}
                  {...(safeLocoValue !== null && !readOnly && !busy ? {onChange:setCvValue} : {})}/>

                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  <Button
                    variant="light"
                    leftSection={<IconRefresh size={17} />}
                    disabled={busy || disconnected || !Number.isInteger(locoCv) || locoCv < 1 || locoCv > 1024 ||
                      (pom && (!pomRead || !Number.isInteger(numberValue(locoAddress)) || numberValue(locoAddress) < 1 || numberValue(locoAddress) > 10239))}
                    onClick={() =>
                      void run(
                        pom ? "pomReadCv" : "readCv",
                        pom ? { address: numberValue(locoAddress), cv: locoCv } : { cv: locoCv },
                        undefined,
                        "locomotive",
                      )
                    }
                  > {i18next.t("ui.readCv")} </Button>

                  <Button
                    color="orange"
                    leftSection={<IconDeviceFloppy size={17} />}
                    disabled={busy || disconnected || readOnly || safeLocoValue === null}
                    onClick={() =>
                      void run(
                        pom ? "pomWriteCv" : "writeCv",
                        {
                          address: numberValue(locoAddress),
                          cv: locoCv,
                          value: locoValue,
                        },
                        `Write CV ${locoCv} = ${locoValue}${
                          pom
                            ? ` to locomotive ${numberValue(locoAddress)} on the main track`
                            : " on the programming track"
                        }?`,
                      )
                    }
                  > {i18next.t("ui.writeCv")} </Button>
                </SimpleGrid>
              </Stack>
            </Card>
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="profile" pt="md">
          <DecoderProfileTab disconnected={status !== "connected"} />
        </Tabs.Panel>

        <Tabs.Panel value="accessory" pt="md">
          <Stack gap="md">
            <Alert
              color="yellow"
              icon={<IconAlertTriangle size={18} />}
              title={i18next.t("ui.twoDifferentProgrammingMethods")}
            > {i18next.t("ui.cvProgrammingUsesTheIsolatedProgOutputAddressLearningUses")} </Alert>

            <Card withBorder radius={5} p="lg">
              <Stack gap="md">
                <Title order={4}>{i18next.t("ui.accessoryDecoderCv")}</Title>

                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  <NumberInput
                    label="CV"
                    value={accessoryCv}
                    onChange={setAccessoryCv}
                    min={1}
                    max={1024}
                    allowDecimal={false}
                  />

                  <NumberInput
                    label={i18next.t("ui.value")}
                    value={accessoryCvValue}
                    onChange={value => {
                      setAccessoryCvValue(value);
                      setDccReadStatus(current => ({ ...current, accessory: "idle" }));
                    }}
                    error={dccReadStatus.accessory === "nok" ? "NOK" : undefined}
                    placeholder={dccReadStatus.accessory === "reading" ? "Reading..." : undefined}
                    min={0}
                    max={255}
                    allowDecimal={false}
                  />
                </SimpleGrid>

                {safeAccValue !== null && <>
                  <BitEditor value={safeAccValue} onChange={setAccessoryCvValue} />
                  <CvValueFormats value={safeAccValue} />
                  <CvHelpPanel cv={accCv} value={safeAccValue} onChange={setAccessoryCvValue} />
                </>}

                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  <Button
                    variant="light"
                    disabled={busy || disconnected}
                    onClick={() =>
                      void run(
                        "readCv",
                        { cv: accCv },
                        undefined,
                        "accessory",
                      )
                    }
                  > {i18next.t("ui.readCv")} </Button>

                  <Button
                    color="orange"
                    disabled={busy || disconnected || safeAccValue === null}
                    onClick={() =>
                      void run(
                        "writeCv",
                        { cv: accCv, value: accValue },
                        `Write accessory decoder CV ${accCv} = ${accValue} on the PROG output?`,
                        "accessory",
                      )
                    }
                  > {i18next.t("ui.writeCv")} </Button>
                </SimpleGrid>
              </Stack>
            </Card>

            <Card withBorder radius={5} p="lg">
              <Stack gap="md">
                <Title order={4}>{i18next.t("ui.addressLearning")}</Title>

                <NumberInput
                  label={i18next.t("ui.linearAccessoryAddress")}
                  description={i18next.t("ui.dccExRange12044")}
                  value={accessoryAddress}
                  onChange={setAccessoryAddress}
                  min={1}
                  max={2044}
                  allowDecimal={false}
                />

                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  <Button
                    variant="light"
                    disabled={busy || disconnected}
                    onClick={() =>
                      void run(
                        "accessoryLearn",
                        {
                          address: numberValue(accessoryAddress),
                          active: false,
                        },
                      )
                    }
                  > {i18next.t("ui.sendDirection0")} </Button>

                  <Button
                    variant="light"
                    disabled={busy || disconnected}
                    onClick={() =>
                      void run(
                        "accessoryLearn",
                        {
                          address: numberValue(accessoryAddress),
                          active: true,
                        },
                      )
                    }
                  > {i18next.t("ui.sendDirection1")} </Button>
                </SimpleGrid>
              </Stack>
            </Card>
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="digitools" pt="md">
          <Stack gap="md">
            <Alert
              color="yellow"
              icon={<IconAlertTriangle size={18} />}
              title={i18next.t("ui.putTheDeviceIntoProgrammingModeFirst")}
            > {i18next.t("ui.theseButtonsSendANormalAccessoryDirectionToTheMain")} </Alert>

            <Card withBorder radius={5} p="lg">
              <Stack gap="md">
                <div>
                  <Title order={4}>DigiSwitch-8</Title>
                  <Text size="sm" c="dimmed"> {i18next.t("ui.oneAddressSetsTheFirstOutputTheNextThreeAddresses")} </Text>
                </div>

                <NumberInput
                  label={i18next.t("ui.addressOrTimingValue")}
                  value={digiSwitchAddress}
                  onChange={setDigiSwitchAddress}
                  min={1}
                  max={2044}
                  allowDecimal={false}
                />

                <Divider label={i18next.t("ui.shortPrgPressAddress")} labelPosition="center" />

                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  <Button
                    disabled={busy || disconnected}
                    onClick={() =>
                      void run(
                        "accessoryLearn",
                        {
                          address: numberValue(digiSwitchAddress),
                          active: true,
                        },
                      )
                    }
                  > {i18next.t("ui.setK1K4Address")} </Button>

                  <Button
                    disabled={busy || disconnected}
                    onClick={() =>
                      void run(
                        "accessoryLearn",
                        {
                          address: numberValue(digiSwitchAddress),
                          active: false,
                        },
                      )
                    }
                  > {i18next.t("ui.setK5K8Address")} </Button>
                </SimpleGrid>

                <Divider label={i18next.t("ui.prgHeld3SecTiming")} labelPosition="center" />

                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  <Button
                    variant="light"
                    disabled={busy || disconnected}
                    onClick={() =>
                      void run(
                        "accessoryLearn",
                        {
                          address: numberValue(digiSwitchAddress),
                          active: true,
                        },
                      )
                    }
                  > {i18next.t("ui.setK1K4Timing")} </Button>

                  <Button
                    variant="light"
                    disabled={busy || disconnected}
                    onClick={() =>
                      void run(
                        "accessoryLearn",
                        {
                          address: numberValue(digiSwitchAddress),
                          active: false,
                        },
                      )
                    }
                  > {i18next.t("ui.setK5K8Timing")} </Button>
                </SimpleGrid>
              </Stack>
            </Card>

            <Card withBorder radius={5} p="lg">
              <Stack gap="md">
                <div>
                  <Title order={4}>DigiSignal-X4YYY</Title>
                  <Text size="sm" c="dimmed"> {i18next.t("ui.eachSignalGroupLearnsItsStartingAddressFromOneAccessory")} </Text>
                </div>

                <NumberInput
                  label={i18next.t("ui.startingAddress")}
                  value={digiSignalAddress}
                  onChange={setDigiSignalAddress}
                  min={1}
                  max={2044}
                  allowDecimal={false}
                />

                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  <Button
                    disabled={busy || disconnected}
                    onClick={() =>
                      void run(
                        "accessoryLearn",
                        {
                          address: numberValue(digiSignalAddress),
                          active: true,
                        },
                      )
                    }
                  > {i18next.t("ui.setABAddress")} </Button>

                  <Button
                    disabled={busy || disconnected}
                    onClick={() =>
                      void run(
                        "accessoryLearn",
                        {
                          address: numberValue(digiSignalAddress),
                          active: false,
                        },
                      )
                    }
                  > {i18next.t("ui.setCDAddress")} </Button>
                </SimpleGrid>
              </Stack>
            </Card>
          </Stack>
        </Tabs.Panel>
      </Tabs>
      </fieldset>
    </Stack>
  );
}

function Z21ProgrammingPage({
  onBack,
  status,
  info,
}: Props & {
  info: CommandCenterInfo;
}) {
  useTranslation();

  const [busy, setBusy] =
    useState(false);

  const [result, setResult] =
    useState<ProgrammingResponsePayload | null>(null);

  const [serviceCv, setServiceCv] =
    useState<NumberValue>(1);

  const [serviceValue, setServiceValue] =
    useState<NumberValue>(0);

  const [locoAddress, setLocoAddress] =
    useState<NumberValue>(3);

  const [locoCv, setLocoCv] =
    useState<NumberValue>(1);

  const [locoValue, setLocoValue] =
    useState<NumberValue>(0);

  const [accessoryAddress, setAccessoryAddress] =
    useState<NumberValue>(1);

  const [accessoryCv, setAccessoryCv] =
    useState<NumberValue>(1);

  const [accessoryValue, setAccessoryValue] =
    useState<NumberValue>(0);

  const [z21ReadStatus, setZ21ReadStatus] =
    useState<Record<"address" | "service" | "loco" | "accessory", ReadStatus>>({
      address: "idle", service: "idle", loco: "idle", accessory: "idle",
    });

  const disconnected =
    status !== "connected";

  const serviceTarget = useDecoderTarget("prog", disconnected);
  const mainTarget = useDecoderTarget("pom:" + locoAddress, disconnected);
  const serviceProtected = !!protectedCv(numberValue(serviceCv), serviceTarget.decoder);
  const mainProtected = !!protectedCv(numberValue(locoCv), mainTarget.decoder);

  const run = async (
    action: ProgrammingCommandAction,
    values: {
      address?: number;
      cv?: number;
      value?: number;
    },
    onValue?: (value: NumberValue) => void,
    confirmText?: string,
    readTarget?: "service" | "loco" | "accessory",
  ) => {
    const writeDecoder = action === "writeCv" ? serviceTarget.decoder :
      action === "pomWriteCv" ? mainTarget.decoder : undefined;
    if (writeDecoder && protectedCv(values.cv!, writeDecoder)) return;
    if (
      confirmText &&
      !window.confirm(
        confirmText
      )
    ) {
      return;
    }

    const isReading = action === "readCv" ||
      action === "pomReadCv" || action === "accessoryPomReadCv";
    const target = isReading ? readTarget : undefined;
    if (target) {
      onValue?.("");
      setZ21ReadStatus(current => ({ ...current, [target]: "reading" }));
    }

    setBusy(true);
    setResult(null);

    try {
      const requestId =
        `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

      const response =
        await wsApi.programmingRequest(
          requestId,
          action,
          writeDecoder ? {...values, ...writeContext(writeDecoder)} : values,
        );

      const validRead = response.ok &&
        typeof response.value === "number" &&
        Number.isInteger(response.value) &&
        response.value >= 0 && response.value <= 255;
      if (target) {
        setZ21ReadStatus(current => ({ ...current, [target]: validRead ? "ok" : "nok" }));
      }
      setResult(target && !validRead && response.ok
        ? { ...response, ok: false, message: "NOK — invalid or missing CV read value." }
        : response);

      if (target && validRead) {
        if (target === "service") serviceTarget.receive(values.cv!, response.value!);
        if (target === "loco") mainTarget.receive(values.cv!, response.value!);
        onValue?.(response.value!);
      }
    } catch (error) {
      if (target) {
        setZ21ReadStatus(current => ({ ...current, [target]: "nok" }));
      }
      setResult({
        requestId: "local",
        action,
        ok: false,
        message:
          error instanceof Error
            ? error.message
            : "Programming request failed.",
      });
    } finally {
      setBusy(false);
    }
  };

  const programmingRequest = async (
    action: ProgrammingCommandAction,
    values: {
      address?: number;
      cv?: number;
      value?: number;
    },
  ): Promise<ProgrammingResponsePayload> => {
    const requestId =
      `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

    return wsApi.programmingRequest(
      requestId,
      action,
      values,
    );
  };

  const readZ21Address = async (): Promise<void> => {
    // The old address must not survive a failed multi-CV read.
    setLocoAddress("");
    setZ21ReadStatus(current => ({ ...current, address: "reading" }));
    setBusy(true);
    setResult(null);

    try {
      const cv29 =
        await programmingRequest(
          "readCv",
          { cv: 29 },
        );

      if (
        !cv29.ok ||
        typeof cv29.value !== "number" ||
        !Number.isInteger(cv29.value) ||
        cv29.value < 0 || cv29.value > 255
      ) {
        throw new Error(
          cv29.message ??
            "Could not read CV29.",
        );
      }

      let address: number;

      if (
        (cv29.value & 0x20) !== 0
      ) {
        const cv17 =
          await programmingRequest(
            "readCv",
            { cv: 17 },
          );

        const cv18 =
          await programmingRequest(
            "readCv",
            { cv: 18 },
          );

        if (
          !cv17.ok ||
          !cv18.ok ||
          typeof cv17.value !== "number" ||
          typeof cv18.value !== "number" ||
          !Number.isInteger(cv17.value) || cv17.value < 0 || cv17.value > 255 ||
          !Number.isInteger(cv18.value) || cv18.value < 0 || cv18.value > 255
        ) {
          throw new Error(
            cv17.message ??
              cv18.message ??
              "Could not read long locomotive address.",
          );
        }

        address =
          ((cv17.value & 0x3f) << 8) |
          cv18.value;
      } else {
        const cv1 =
          await programmingRequest(
            "readCv",
            { cv: 1 },
          );

        if (
          !cv1.ok ||
          typeof cv1.value !== "number" ||
          !Number.isInteger(cv1.value) || cv1.value < 0 || cv1.value > 255
        ) {
          throw new Error(
            cv1.message ??
              "Could not read short locomotive address.",
          );
        }

        address =
          cv1.value;
      }

      if (!Number.isInteger(address) || address < 1 || address > 10239)
        throw new Error("Invalid decoder address returned by command station.");
      setLocoAddress(address);
      setZ21ReadStatus(current => ({ ...current, address: "ok" }));

      setResult({
        requestId: "z21-address-read",
        action: "readAddress",
        ok: true,
        message:
          "Locomotive address read from DCC address CVs.",
        value:
          address,
      });
    } catch (error) {
      setZ21ReadStatus(current => ({ ...current, address: "nok" }));
      setResult({
        requestId: "z21-address-read",
        action: "readAddress",
        ok: false,
        message:
          error instanceof Error
            ? error.message
            : String(error),
      });
    } finally {
      setBusy(false);
    }
  };

  const writeZ21Address = async (): Promise<void> => {
    const address =
      numberValue(locoAddress);

    if (
      !Number.isInteger(address) ||
      address < 1 ||
      address > 10239
    ) {
      setResult({
        requestId: "z21-address-write",
        action: "writeAddress",
        ok: false,
        message:
          "Invalid locomotive address.",
      });
      return;
    }

    if (
      !window.confirm(
        `Write locomotive address ${address} on the programming track?`,
      )
    ) {
      return;
    }

    setBusy(true);
    setResult(null);

    try {
      const cv29 =
        await programmingRequest(
          "readCv",
          { cv: 29 },
        );

      if (
        !cv29.ok ||
        typeof cv29.value !== "number"
      ) {
        throw new Error(
          cv29.message ??
            "Could not read CV29 before changing the address.",
        );
      }

      const writes:
        Array<{
          cv: number;
          value: number;
        }> =
        address <= 127
          ? [
              {
                cv: 1,
                value: address,
              },
              {
                cv: 29,
                value:
                  cv29.value &
                  ~0x20,
              },
            ]
          : [
              {
                cv: 17,
                value:
                  0xc0 |
                  ((address >> 8) & 0x3f),
              },
              {
                cv: 18,
                value:
                  address &
                  0xff,
              },
              {
                cv: 29,
                value:
                  cv29.value |
                  0x20,
              },
            ];

      for (
        const write of writes
      ) {
        const response =
          await programmingRequest(
            "writeCv",
            write,
          );

        if (!response.ok) {
          throw new Error(
            response.message ??
              `Could not write CV${write.cv}.`,
          );
        }
      }

      setResult({
        requestId: "z21-address-write",
        action: "writeAddress",
        ok: true,
        message:
          "Locomotive address written through standard DCC address CVs.",
        value:
          address,
      });
    } catch (error) {
      setResult({
        requestId: "z21-address-write",
        action: "writeAddress",
        ok: false,
        message:
          error instanceof Error
            ? error.message
            : String(error),
      });
    } finally {
      setBusy(false);
    }
  };

  const serviceCvNumber =
    numberValue(serviceCv);

  const serviceCvValue =
    numberValue(serviceValue);

  const locoCvNumber =
    numberValue(locoCv);

  const locoCvValue =
    numberValue(locoValue);

  const accessoryCvNumber =
    numberValue(accessoryCv);

  const accessoryCvValue =
    numberValue(accessoryValue);

  return (
    <Stack gap="lg">
      <Group justify="space-between">
        <Button
          variant="subtle"
          color="gray"
          leftSection={<IconArrowLeft size={18} />}
          onClick={onBack}
        >
          {i18next.t("ui.backToHome")}
        </Button>

        <Group gap="xs">
          <Badge variant="light" color="blue">
            {info.name}
          </Badge>

          <Badge
            color={disconnected ? "red" : "teal"}
            variant={disconnected ? "filled" : "light"}
          >
            {disconnected
              ? i18next.t("ui.offline2")
              : i18next.t("ui.connected2")}
          </Badge>
        </Group>
      </Group>

      <Group gap="sm" wrap="nowrap">
        <ThemeIcon
          size={42}
          radius="md"
          variant="light"
          color="orange"
        >
          <IconTool size={24} />
        </ThemeIcon>

        <div>
          <Title order={3}>
            {i18next.t("ui.decoderProgramming")}
          </Title>

          <Text size="sm" c="dimmed">
            {["loconet", "loconet-serial"].includes(info.type.toLowerCase())
              ? "LocoNet · YD7010 · CV programming via PROG TRACK or POM"
              : i18next.t("ui.z21ProgrammingSubtitle")}
          </Text>
        </div>
      </Group>

      {disconnected && (
        <Alert
          color="red"
          icon={<IconAlertTriangle size={18} />}
        >
          {i18next.t("ui.connectToTheCommandCenterBeforeSendingProgrammingCommands")}
        </Alert>
      )}

      <ProgrammingResult result={result} />

      <fieldset
        disabled={busy || disconnected}
        style={{
          border: 0,
          padding: 0,
          margin: 0,
          minWidth: 0,
        }}
      >
        <Tabs
          defaultValue="service"
          keepMounted={false}
        >
          <Tabs.List grow>
            <Tabs.Tab
              value="service"
              leftSection={<IconTool size={16} />}
            >
              {i18next.t("ui.programmingTrack")}
            </Tabs.Tab>

            <Tabs.Tab value="profile">
              Profile
            </Tabs.Tab>

            <Tabs.Tab
              value="loco-pom"
              leftSection={<IconTrain size={16} />}
            >
              {i18next.t("ui.locoPom")}
            </Tabs.Tab>

            <Tabs.Tab
              value="accessory-pom"
              leftSection={<IconDeviceFloppy size={16} />}
            >
              {i18next.t("ui.accessoryPom")}
            </Tabs.Tab>

            <Tabs.Tab
              value="help"
              leftSection={<IconHelpCircle size={16} />}
            >
              {i18next.t("ui.help")}
            </Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel value="service" pt="md">
            <Stack gap="md">
              <Alert
                color="yellow"
                icon={<IconAlertTriangle size={18} />}
                title={i18next.t("ui.programmingTrackSafety")}
              >
                {["loconet", "loconet-serial"].includes(info.type.toLowerCase())
                  ? "Service-mode CV programming uses the YD7010 PROG TRACK output. Electrically isolate the programming track from the main layout. Only place the decoder being programmed on it."
                  : i18next.t("ui.z21ServiceModeInfo")}
              </Alert>

              <Card withBorder radius={5} p="lg">
                <Stack gap="md">
                  <div>
                    <Title order={4}>
                      {i18next.t("ui.locomotiveAddress")}
                    </Title>

                  </div>

                  <NumberInput
                    label={i18next.t("ui.address")}
                    value={locoAddress}
                    onChange={value => {
                        setLocoAddress(value);
                        setZ21ReadStatus(current => ({ ...current, address: "idle" }));
                      }}
                      error={z21ReadStatus.address === "nok" ? "NOK" : undefined}
                      placeholder={z21ReadStatus.address === "reading" ? "Reading..." : undefined}
                    min={1}
                    max={10239}
                    allowDecimal={false}
                  />

                  <SimpleGrid cols={{ base: 1, sm: 2 }}>
                    <Button
                      variant="light"
                      leftSection={<IconRefresh size={17} />}
                      disabled={busy || disconnected}
                      onClick={() =>
                        void readZ21Address()
                      }
                    >
                      {i18next.t("ui.readAddress")}
                    </Button>

                    <Button
                      color="orange"
                      leftSection={<IconDeviceFloppy size={17} />}
                      disabled={busy || disconnected || !Number.isInteger(numberValue(locoAddress))}
                      onClick={() =>
                        void writeZ21Address()
                      }
                    >
                      {i18next.t("ui.writeAddress")}
                    </Button>
                  </SimpleGrid>
                </Stack>
              </Card>

              <Card withBorder radius={5} p="lg">
                <Stack gap="md">
                  <Title order={4}>
                    {i18next.t("ui.configurationVariable")}
                  </Title>

                  <SimpleGrid cols={{ base: 1, sm: 2 }}>
                    <NumberInput
                      label="CV"
                      value={serviceCv}
                      disabled={busy}
                      onChange={value => {setServiceCv(value); setServiceValue("");}}
                      min={1}
                      max={1024}
                      allowDecimal={false}
                    />

                    <NumberInput
                      label={i18next.t("ui.value")}
                      value={serviceValue}
                      disabled={busy}
                      readOnly={serviceProtected}
                      hideControls={serviceProtected}
                      onChange={value => {
                        setServiceValue(value);
                        setZ21ReadStatus(current => ({ ...current, service: "idle" }));
                      }}
                      error={z21ReadStatus.service === "nok" ? "NOK" : undefined}
                      placeholder={z21ReadStatus.service === "reading" ? "Reading..." : undefined}
                      min={0}
                      max={255}
                      allowDecimal={false}
                    />
                  </SimpleGrid>
                  <DecoderInfo decoder={serviceTarget.decoder}/>
                  {Number.isFinite(serviceCvValue) && <>
                  <BitEditor
                    disabled={serviceProtected || busy}
                    value={serviceCvValue}
                    onChange={setServiceValue}
                  />

                  <CvValueFormats
                    value={serviceCvValue}
                  />

                  </>}
                  <CvHelpPanel
                    decoder={serviceTarget.decoder}
                    cv={serviceCvNumber}
                    value={serviceCvValue}
                    {...(Number.isFinite(serviceCvValue) && !serviceProtected && !busy ? {onChange:setServiceValue} : {})}
                  />

                  <SimpleGrid cols={{ base: 1, sm: 2 }}>
                    <Button
                      variant="light"
                      leftSection={<IconRefresh size={17} />}
                      disabled={
                        busy ||
                        disconnected ||
                        !info.capabilities.serviceModeProgramming
                      }
                      onClick={() =>
                        void run(
                          "readCv",
                          {
                            cv: serviceCvNumber,
                          },
                          setServiceValue,
                          undefined,
                          "service",
                        )
                      }
                    >
                      {i18next.t("ui.readCv")}
                    </Button>

                    <Button
                      color="orange"
                      leftSection={<IconDeviceFloppy size={17} />}
                      disabled={
                        busy ||
                        disconnected ||
                        !info.capabilities.serviceModeProgramming ||
                        serviceProtected || !Number.isInteger(serviceCvValue) || serviceCvValue < 0 || serviceCvValue > 255
                      }
                      onClick={() =>
                        void run(
                          "writeCv",
                          {
                            cv: serviceCvNumber,
                            value: serviceCvValue,
                          },
                          undefined,
                          `Write CV ${serviceCvNumber} = ${serviceCvValue} on the programming track?`,
                        )
                      }
                    >
                      {i18next.t("ui.writeCv")}
                    </Button>
                  </SimpleGrid>
                </Stack>
              </Card>
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="profile" pt="md">
            <DecoderProfileTab disconnected={disconnected} />
          </Tabs.Panel>

          <Tabs.Panel value="loco-pom" pt="md">
            <Stack gap="md">
              <Alert
                color="blue"
                icon={<IconHelpCircle size={18} />}
              >
                {i18next.t("locoEditor.cvRailCom")}
              </Alert>

              <Alert
                color="yellow"
                icon={<IconAlertTriangle size={18} />}
              >
                {i18next.t("locoEditor.cvMain")}
              </Alert>

              <Card withBorder radius={5} p="lg">
                <Stack gap="md">
                  <SimpleGrid cols={{ base: 1, sm: 3 }}>
                    <NumberInput
                      label={i18next.t("ui.locomotiveAddress")}
                      value={locoAddress}
                      disabled={busy}
                      onChange={value => {
                        setLocoAddress(value);
                        setLocoValue("");
                        setZ21ReadStatus(current => ({ ...current, address: "idle" }));
                      }}
                      error={z21ReadStatus.address === "nok" ? "NOK" : undefined}
                      placeholder={z21ReadStatus.address === "reading" ? "Reading..." : undefined}
                      min={1}
                      max={9999}
                      allowDecimal={false}
                    />

                    <NumberInput
                      label="CV"
                      value={locoCv}
                      disabled={busy}
                      onChange={value => {setLocoCv(value); setLocoValue("");}}
                      min={1}
                      max={1024}
                      allowDecimal={false}
                    />

                    <NumberInput
                      label={i18next.t("ui.value")}
                      value={locoValue}
                      disabled={busy}
                      readOnly={mainProtected}
                      hideControls={mainProtected}
                      onChange={value => {
                        setLocoValue(value);
                        setZ21ReadStatus(current => ({ ...current, loco: "idle" }));
                      }}
                      error={z21ReadStatus.loco === "nok" ? "NOK" : undefined}
                      placeholder={z21ReadStatus.loco === "reading" ? "Reading..." : undefined}
                      min={0}
                      max={255}
                      allowDecimal={false}
                    />
                  </SimpleGrid>
                  <DecoderInfo decoder={mainTarget.decoder}/>
                  {Number.isFinite(locoCvValue) && <>
                  <BitEditor
                    disabled={mainProtected || busy}
                    value={locoCvValue}
                    onChange={setLocoValue}
                  />

                  <CvValueFormats
                    value={locoCvValue}
                  />

                  </>}
                  <CvHelpPanel
                    decoder={mainTarget.decoder}
                    cv={locoCvNumber}
                    value={locoCvValue}
                    {...(Number.isFinite(locoCvValue) && !mainProtected && !busy ? {onChange:setLocoValue} : {})}
                  />

                  <SimpleGrid cols={{ base: 1, sm: 2 }}>
                    <Button
                      variant="light"
                      leftSection={<IconRefresh size={17} />}
                      disabled={
                        busy ||
                        disconnected ||
                        !info.capabilities.pomRead
                      }
                      onClick={() =>
                        void run(
                          "pomReadCv",
                          {
                            address: numberValue(locoAddress),
                            cv: locoCvNumber,
                          },
                          setLocoValue,
                          undefined,
                          "loco",
                        )
                      }
                    >
                      {i18next.t("ui.readCv")}
                    </Button>

                    <Button
                      color="orange"
                      leftSection={<IconDeviceFloppy size={17} />}
                      disabled={
                        busy ||
                        disconnected ||
                        !info.capabilities.pomProgramming ||
                        mainProtected || !Number.isInteger(locoCvValue) || locoCvValue < 0 || locoCvValue > 255
                      }
                      onClick={() =>
                        void run(
                          "pomWriteCv",
                          {
                            address: numberValue(locoAddress),
                            cv: locoCvNumber,
                            value: locoCvValue,
                          },
                          undefined,
                          `Write CV ${locoCvNumber} = ${locoCvValue} to locomotive ${numberValue(locoAddress)} on the main track?`,
                        )
                      }
                    >
                      {i18next.t("ui.writeCv")}
                    </Button>
                  </SimpleGrid>
                </Stack>
              </Card>
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="accessory-pom" pt="md">
            <Stack gap="md">
              {["loconet", "loconet-serial"].includes(info.type.toLowerCase()) && (
                <Alert color="yellow" icon={<IconAlertTriangle size={18} />}>
                  LocoNet accessory POM writes address the whole basic accessory decoder
                  (decoder address 1–511), not an individual turnout or signal output.
                  Writes are not verified by the decoder; accessory POM reads are unavailable.
                </Alert>
              )}
              <Alert
                color="blue"
                icon={<IconHelpCircle size={18} />}
              >
                {i18next.t("locoEditor.cvRailCom")}
              </Alert>

              <Card withBorder radius={5} p="lg">
                <Stack gap="md">
                  <SimpleGrid cols={{ base: 1, sm: 3 }}>
                    <NumberInput
                      label={i18next.t("ui.accessoryDecoderAddress")}
                      value={accessoryAddress}
                      onChange={setAccessoryAddress}
                      min={1}
                      max={["loconet", "loconet-serial"].includes(info.type.toLowerCase()) ? 511 : 512}
                      allowDecimal={false}
                    />

                    <NumberInput
                      label="CV"
                      value={accessoryCv}
                      onChange={setAccessoryCv}
                      min={1}
                      max={1024}
                      allowDecimal={false}
                    />

                    <NumberInput
                      label={i18next.t("ui.value")}
                      value={accessoryValue}
                      onChange={value => {
                        setAccessoryValue(value);
                        setZ21ReadStatus(current => ({ ...current, accessory: "idle" }));
                      }}
                      error={z21ReadStatus.accessory === "nok" ? "NOK" : undefined}
                      placeholder={z21ReadStatus.accessory === "reading" ? "Reading..." : undefined}
                      min={0}
                      max={255}
                      allowDecimal={false}
                    />
                  </SimpleGrid>
                  {Number.isFinite(accessoryCvValue) && <>
<BitEditor
                    value={accessoryCvValue}
                    onChange={setAccessoryValue}
                  />

                  <CvValueFormats
                    value={accessoryCvValue}
                  />

                  <CvHelpPanel
                    cv={accessoryCvNumber}
                    value={accessoryCvValue}
                    onChange={setAccessoryValue}
                  />
                  </>}

                  <SimpleGrid cols={{ base: 1, sm: 2 }}>
                    <Button
                      variant="light"
                      leftSection={<IconRefresh size={17} />}
                      disabled={
                        busy ||
                        disconnected ||
                        !info.capabilities.accessoryPomRead
                      }
                      onClick={() =>
                        void run(
                          "accessoryPomReadCv",
                          {
                            address: numberValue(accessoryAddress),
                            cv: accessoryCvNumber,
                          },
                          setAccessoryValue,
                          undefined,
                          "accessory",
                        )
                      }
                    >
                      {i18next.t("ui.readCv")}
                    </Button>

                    <Button
                      color="orange"
                      leftSection={<IconDeviceFloppy size={17} />}
                      disabled={
                        busy ||
                        disconnected ||
                        !info.capabilities.accessoryPomProgramming ||
                        !Number.isInteger(accessoryCvValue) || accessoryCvValue < 0 || accessoryCvValue > 255
                      }
                      onClick={() =>
                        void run(
                          "accessoryPomWriteCv",
                          {
                            address: numberValue(accessoryAddress),
                            cv: accessoryCvNumber,
                            value: accessoryCvValue,
                          },
                          undefined,
                          `Write accessory decoder CV ${accessoryCvNumber} = ${accessoryCvValue} to decoder ${numberValue(accessoryAddress)} on the main track?`,
                        )
                      }
                    >
                      {i18next.t("ui.writeCv")}
                    </Button>
                  </SimpleGrid>
                </Stack>
              </Card>
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="help" pt="md">
            <Stack gap="md">
              <Alert
                color="blue"
                icon={<IconHelpCircle size={18} />}
              >
                {["loconet", "loconet-serial"].includes(info.type.toLowerCase())
                  ? "Use the YD7010 PROG TRACK for service-mode CV programming. Keep it electrically separate from the main track."
                  : i18next.t("ui.z21ServiceModeInfo")}
              </Alert>

              <Alert
                color="blue"
                icon={<IconHelpCircle size={18} />}
              >
                {i18next.t("locoEditor.cvRailCom")}
              </Alert>

            </Stack>
          </Tabs.Panel>
        </Tabs>
      </fieldset>
    </Stack>
  );
}

export default function ProgrammingPage(props: Props) {
  useTranslation();
  const [info, setInfo] = useState<CommandCenterInfo | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    void getCommandCenterInfo()
      .then(value => {
        if (active) {
          setInfo(value);
        }
      })
      .catch(cause => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : String(cause),
          );
        }
      });

    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <Stack gap="lg">
        <Button
          variant="subtle"
          color="gray"
          leftSection={<IconArrowLeft size={18} />}
          onClick={props.onBack}
          style={{ alignSelf: "flex-start" }}
        > {i18next.t("ui.backToHome")} </Button>

        <Alert color="red" icon={<IconAlertTriangle size={18} />}>
          {error}
        </Alert>
      </Stack>
    );
  }

  if (!info) {
    return (
      <Group justify="center" py="xl">
        <Loader />
      </Group>
    );
  }

  if (
    info.type.toLowerCase() === "z21" ||
    ["loconet", "loconet-serial"].includes(info.type.toLowerCase())
  ) {
    return (
      <Z21ProgrammingPage
        {...props}
        info={info}
      />
    );
  }

  if (
    info.capabilities.serviceModeProgramming &&
    info.capabilities.rawCommand
  ) {
    return <DccExProgrammingPage {...props} pomRead={info.capabilities.pomRead} />;
  }

  return (
    <ProgrammingUnsupported
      info={info}
      onBack={props.onBack}
    />
  );
}
