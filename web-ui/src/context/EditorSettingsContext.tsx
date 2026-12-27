import React, { createContext, useContext, useEffect, useMemo, useState } from "react";

export type EditorSettings = {
    showOccupacySensorAddress: boolean;
    showSensorAddress: boolean;
    showSignalAddress: boolean;
    showTurnoutAddress: boolean;
    showSegments: boolean;
    showReservedRoutes: boolean;
    showPlannedRoutes: boolean;
    showGrid: boolean;
    showLayoutWarnings: boolean;
    snapToGrid: boolean;
    showElementNames: boolean;
    showBlockNames: boolean;
    showOrientation?: boolean;
    showBuildings: boolean;
    showLabels: boolean;
    showEconomyCards: boolean;
};

const STORAGE_KEY = "dcc-express.editor.settings";

const defaultEditorSettings: EditorSettings = {
    showOccupacySensorAddress: false,
    showSensorAddress: false,
    showSignalAddress: false,
    showTurnoutAddress: false,
    showSegments: false,
    showReservedRoutes: true,
    showPlannedRoutes: true,
    showGrid: true,
    showLayoutWarnings: true,
    snapToGrid: true,
    showElementNames: false,
    showBlockNames: false,
    showOrientation: true,
    showBuildings: true,
    showLabels: true,
    showEconomyCards: true,
};

type EditorSettingsContextValue = {
    settings: EditorSettings;
    setSettings: React.Dispatch<React.SetStateAction<EditorSettings>>;
    updateSettings: (patch: Partial<EditorSettings>) => void;
    resetSettings: () => void;
};

const EditorSettingsContext = createContext<EditorSettingsContextValue | null>(null);

function loadSettings(): EditorSettings {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return defaultEditorSettings;

        const parsed = JSON.parse(raw) as Partial<EditorSettings>;

        return {
            showOccupacySensorAddress:
                typeof parsed.showOccupacySensorAddress === "boolean"
                    ? parsed.showOccupacySensorAddress
                    : defaultEditorSettings.showOccupacySensorAddress,
            showSensorAddress:
                typeof parsed.showSensorAddress === "boolean"
                    ? parsed.showSensorAddress
                    : defaultEditorSettings.showSensorAddress,
            showSignalAddress:
                typeof parsed.showSignalAddress === "boolean"
                    ? parsed.showSignalAddress
                    : defaultEditorSettings.showSignalAddress,
            showTurnoutAddress:
                typeof parsed.showTurnoutAddress === "boolean"
                    ? parsed.showTurnoutAddress
                    : defaultEditorSettings.showTurnoutAddress,
            showSegments:
                typeof parsed.showSegments === "boolean"
                    ? parsed.showSegments
                    : defaultEditorSettings.showSegments,

            showBlockNames:
                typeof parsed.showBlockNames === "boolean"
                    ? parsed.showBlockNames
                    : defaultEditorSettings.showBlockNames,
            showOrientation: typeof parsed.showOrientation === "boolean" ? parsed.showOrientation : true,
            showBuildings:
                typeof parsed.showBuildings === "boolean"
                    ? parsed.showBuildings
                    : defaultEditorSettings.showBuildings,

            showLabels: parsed.showLabels !== false,
            showReservedRoutes: parsed.showReservedRoutes !== false,
            showPlannedRoutes: parsed.showPlannedRoutes !== false,
            showEconomyCards: parsed.showEconomyCards !== false,
            showGrid:
                typeof parsed.showGrid === "boolean"
                    ? parsed.showGrid
                    : defaultEditorSettings.showGrid,
            showLayoutWarnings:
                typeof parsed.showLayoutWarnings === "boolean"
                    ? parsed.showLayoutWarnings
                    : defaultEditorSettings.showLayoutWarnings,
            snapToGrid:
                typeof parsed.snapToGrid === "boolean"
                    ? parsed.snapToGrid
                    : defaultEditorSettings.snapToGrid,
            showElementNames:
                typeof parsed.showElementNames === "boolean"
                    ? parsed.showElementNames
                    : defaultEditorSettings.showElementNames,
        };
    } catch {
        return defaultEditorSettings;
    }
}

export function EditorSettingsProvider({ children }: { children: React.ReactNode }) {
    const [settings, setSettings] = useState<EditorSettings>(() => loadSettings());

    useEffect(() => {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
        } catch {
            // ignore
        }
    }, [settings]);

    const value = useMemo<EditorSettingsContextValue>(() => {
        return {
            settings,
            setSettings,
            updateSettings: (patch) => {
                setSettings((prev) => ({ ...prev, ...patch }));
            },
            resetSettings: () => {
                setSettings(defaultEditorSettings);
            },
        };
    }, [settings]);

    return (
        <EditorSettingsContext.Provider value={value}>
            {children}
        </EditorSettingsContext.Provider>
    );
}

export function useShowOrientation(): boolean {
    return useContext(EditorSettingsContext)?.settings.showOrientation !== false;
}

export function useShowLayoutWarnings(): boolean {
    return useContext(EditorSettingsContext)?.settings.showLayoutWarnings ?? defaultEditorSettings.showLayoutWarnings;
}

export function useEditorSettings(): EditorSettingsContextValue {
    const ctx = useContext(EditorSettingsContext);
    if (!ctx) {
        throw new Error("useEditorSettings must be used inside EditorSettingsProvider");
    }
    return ctx;
}
