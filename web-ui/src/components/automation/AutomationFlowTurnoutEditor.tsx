import {
  ActionIcon,
  Alert,
  Group,
  Loader,
  Select,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";

import {
  IconRefresh,
} from "@tabler/icons-react";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import i18next from "i18next";

import type {
  AutomationFlowNodeData,
} from "../../domain/automationFlow";

import {
  loadAutomationTurnoutCatalog,
  type AutomationTurnoutOption,
} from "../../services/automationTurnoutCatalog";

type Props = {
  data:
    AutomationFlowNodeData;
  onChange: (
    patch:
      Partial<AutomationFlowNodeData>
  ) => void;
  inputOnly?: boolean;
};

function t(
  key: string,
  fallback: string
): string {
  return i18next.t(
    key,
    {
      defaultValue:
        fallback,
    }
  );
}

export function turnoutStateLabel(key?: string, fallback?: string): string {
  if (key === "closed" || key === "thrown") return i18next.t("ui.flow_" + key);
  if (key === "left" || key === "straight" || key === "right") return i18next.t("ui." + key);
  return fallback || key || "";
}

export default function AutomationFlowTurnoutEditor({
  data,
  onChange,
  inputOnly = false,
}: Props) {
  const [
    catalog,
    setCatalog,
  ] =
    useState<
      AutomationTurnoutOption[]
    >([]);

  const [
    loading,
    setLoading,
  ] =
    useState(false);

  const [
    error,
    setError,
  ] =
    useState<
      string |
      null
    >(null);

  const load =
    useCallback(
      async () => {
        setLoading(
          true
        );
        setError(
          null
        );

        try {
          setCatalog(
            await loadAutomationTurnoutCatalog()
          );
        } catch (loadError) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : String(loadError)
          );
        } finally {
          setLoading(
            false
          );
        }
      },
      []
    );

  useEffect(
    () => {
      void load();
    },
    [
      load,
    ]
  );

  const selected =
    useMemo(
      () =>
        catalog.find(
          option =>
            option.id ===
            (
              data.turnoutElementId ??
              0
            )
        ),
      [
        catalog,
        data.turnoutElementId,
      ]
    );

  useEffect(
    () => {
      if (!selected) {
        return;
      }

      if (inputOnly) {
        const currentAddresses =
          JSON.stringify(
            data.turnoutAddresses ??
            []
          );

        const nextAddresses =
          JSON.stringify(
            selected.addresses
          );

        if (
          data.turnoutElementId ===
            selected.id &&
          data.turnoutLabel ===
            selected.label &&
          currentAddresses ===
            nextAddresses
        ) {
          return;
        }

        onChange({
          turnoutElementId:
            selected.id,
          turnoutLabel:
            selected.label,
          turnoutAddresses:
            [...selected.addresses],
        });

        return;
      }

      const state =
        selected.states.find(
          option =>
            option.value ===
            data.turnoutStateKey
        ) ??
        selected.states[0];

      if (!state) {
        return;
      }

      const currentCommands =
        JSON.stringify(
          data.turnoutCommands ??
          []
        );

      const nextCommands =
        JSON.stringify(
          state.commands
        );

      if (
        data.turnoutLabel ===
          selected.label &&
        data.turnoutStateKey ===
          state.value &&
        data.turnoutStateLabel ===
          state.label &&
        currentCommands ===
          nextCommands
      ) {
        return;
      }

      onChange({
        turnoutElementId:
          selected.id,
        turnoutLabel:
          selected.label,
        turnoutAddresses:
          [...selected.addresses],
        turnoutStateKey:
          state.value,
        turnoutStateLabel:
          state.label,
        turnoutCommands:
          state.commands.map(
            command => ({
              ...command,
            })
          ),
      });
    },
    [
      selected,
      data.turnoutAddresses,
      data.turnoutCommands,
      data.turnoutElementId,
      data.turnoutLabel,
      data.turnoutStateKey,
      data.turnoutStateLabel,
      inputOnly,
      onChange,
    ]
  );

  useEffect(
    () => {
      if (
        catalog.length ===
          0 ||
        data.turnoutElementId
      ) {
        return;
      }

      const legacyAddress =
        data.turnoutAddress ??
        0;

      const legacy =
        catalog.find(
          option =>
            option.addresses.includes(
              legacyAddress
            )
        );

      if (!legacy) {
        return;
      }

      if (inputOnly) {
        onChange({
          turnoutElementId:
            legacy.id,
          turnoutLabel:
            legacy.label,
          turnoutAddresses:
            [...legacy.addresses],
        });

        return;
      }

      const state =
        legacy.states.find(
          option =>
            option.commands.length ===
              1 &&
            option.commands[0]?.closed ===
              (
                data.turnoutClosed !==
                false
              )
        ) ??
        legacy.states[0];

      if (!state) {
        return;
      }

      onChange({
        turnoutElementId:
          legacy.id,
        turnoutLabel:
          legacy.label,
        turnoutAddresses:
          [...legacy.addresses],
        turnoutStateKey:
          state.value,
        turnoutStateLabel:
          state.label,
        turnoutCommands:
          state.commands.map(
            command => ({
              ...command,
            })
          ),
      });
    },
    [
      catalog,
      data.turnoutAddress,
      data.turnoutClosed,
      data.turnoutElementId,
      inputOnly,
      onChange,
    ]
  );

  const selectTurnout =
    (
      value:
        string |
        null
    ): void => {
      const id =
        Number(
          value ??
          0
        );

      const option =
        catalog.find(
          item =>
            item.id ===
            id
        );

      if (!option) {
        return;
      }

      if (inputOnly) {
        onChange({
          turnoutElementId:
            option.id,
          turnoutLabel:
            option.label,
          turnoutAddresses:
            [...option.addresses],
        });

        return;
      }

      const state =
        option.states[0];

      if (!state) {
        return;
      }

      onChange({
        turnoutElementId:
          option.id,
        turnoutLabel:
          option.label,
        turnoutAddresses:
          [...option.addresses],
        turnoutStateKey:
          state.value,
        turnoutStateLabel:
          state.label,
        turnoutCommands:
          state.commands.map(
            command => ({
              ...command,
            })
          ),
      });
    };

  const selectState =
    (
      value:
        string |
        null
    ): void => {
      if (!selected) {
        return;
      }

      const state =
        selected.states.find(
          item =>
            item.value ===
            value
        );

      if (!state) {
        return;
      }

      onChange({
        turnoutStateKey:
          state.value,
        turnoutStateLabel:
          state.label,
        turnoutCommands:
          state.commands.map(
            command => ({
              ...command,
            })
          ),
      });
    };

  return (
    <Stack gap="sm">
      <Group
        align="flex-end"
        gap="xs"
        wrap="nowrap"
      >
        <Select
          label={
            t(
              "ui.flowTurnout",
              "Turnout"
            )
          }
          placeholder={
            t(
              "ui.flowSelectTurnout",
              "Select turnout"
            )
          }
          value={
            data.turnoutElementId
              ? String(
                  data.turnoutElementId
                )
              : null
          }
          data={
            catalog.map(
              option => ({
                value:
                  String(
                    option.id
                  ),
                label:
                  option.label,
              })
            )
          }
          searchable
          disabled={
            loading
          }
          onChange={
            selectTurnout
          }
          style={{
            flex: 1,
          }}
        />

        <Tooltip
          label={
            t(
              "ui.reload",
              "Reload"
            )
          }
        >
          <ActionIcon
            variant="light"
            mb={1}
            loading={
              loading
            }
            onClick={
              () =>
                void load()
            }
          >
            <IconRefresh
              size={16}
            />
          </ActionIcon>
        </Tooltip>
      </Group>

      {loading &&
        catalog.length ===
          0 && (
        <Group gap="xs">
          <Loader
            size="xs"
          />
          <Text
            size="xs"
            c="dimmed"
          >
            {
              t(
                "ui.flowLoadingTurnouts",
                "Loading turnouts..."
              )
            }
          </Text>
        </Group>
      )}

      {error && (
        <Alert
          color="red"
          py="xs"
        >
          {error}
        </Alert>
      )}

      {!loading &&
        !error &&
        catalog.length ===
          0 && (
        <Alert
          color="yellow"
          py="xs"
        >
          {
            t(
              "ui.flowNoConfiguredTurnouts",
              "No configured turnouts were found in the layout."
            )
          }
        </Alert>
      )}

      {selected && (
        <>
          {!inputOnly && (
          <Select
            label={
              t(
                "ui.flowTurnoutState",
                "Turnout state"
              )
            }
            value={
              data.turnoutStateKey ||
              selected.states[0]?.value ||
              null
            }
            data={
              selected.states.map(
                state => ({
                  value:
                    state.value,
                  label: turnoutStateLabel(state.value, state.label),
                })
              )
            }
            allowDeselect={
              false
            }
            onChange={
              selectState
            }
          />
          )}

          <Text
            size="xs"
            c="dimmed"
          >
            {
              selected.addresses
                .map(
                  address =>
                    `#${address}`
                )
                .join(
                  " / "
                )
            }
            {" · "}
            {
              selected.kind ===
                "threeway"
                ? t("ui.flowThreeWayType", "Three-way turnout")
                : selected.kind === "double"
                  ? t("ui.flowDoubleType", "Double turnout")
                  : t("ui.flowTurnout", "Turnout")
            }
          </Text>
        </>
      )}
    </Stack>
  );
}
