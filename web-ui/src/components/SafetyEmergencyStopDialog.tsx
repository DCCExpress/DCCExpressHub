import { useEffect, useState } from "react";
import { Alert, Badge, Button, Group, Paper, Stack, Text } from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import i18next from "i18next";

import AppModal from "@/components/common/AppModal";
import { wsClient } from "@/services/wsClient";
import type { SafetyEmergencyStopPayload } from "@/domain/wsTypes";

function DetailRow({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <Group
      justify="space-between"
      gap="xs"
      wrap="nowrap"
    >
      <Text
        size="sm"
        c="dimmed"
      >
        {label}
      </Text>

      <Text
        size="sm"
        fw={700}
        ta="right"
      >
        {value}
      </Text>
    </Group>
  );
}

function formatBlockLabel(
  name: string,
  blockId: number
): string {
  const idLabel = `#${blockId}`;
  const trimmed = name.trim();

  if (!trimmed) {
    return idLabel;
  }

  return trimmed;
}

export function ReedTripDetails({ trip }: { trip: SafetyEmergencyStopPayload }) {
  const { t } = useTranslation();
  const label = (name: string, id: number, sensor?: number | null) =>
    formatBlockLabel(name, id) + (sensor ? " · #" + sensor : "");
  return <>
    <Group justify="space-between">
      <Text size="sm" fw={600}>{t("ui.reedDetected")}</Text>
      <Badge color="red" size="lg">{label(trip.blockName, trip.blockId, trip.sensorAddress)}</Badge>
    </Group>
    {!trip.expectedBlocks.length && <>
      <DetailRow label={t("ui.affectedMovements")} value={trip.movementNames.join(", ") || "—"}/>
      <DetailRow label={t("ui.activeLocomotives")} value={trip.activeLocoAddresses.map(address => "#" + address).join(", ") || "—"}/>
    </>}
    {trip.expectedBlocks.map((expected, i) => (
      <Paper key={i} withBorder radius="md" p="sm">
        <Stack gap="xs">
          <Text size="sm" fw={600}>{expected.movementName} · {t("ui.reedLoco", { address: expected.locoAddress })}</Text>
          <Group justify="space-between">
            <Text size="sm">{t("ui.reedNext")}</Text>
            <Badge color="teal" size="lg" variant="light">{label(expected.blockName, expected.blockId, expected.sensorAddress)}</Badge>
          </Group>
          {!!expected.routeBlocks?.length && <>
            <Text size="xs" c="dimmed">{t("ui.reedPath")}</Text>
            <Group gap={5}>
              {expected.routeBlocks.map((block, index) => (
                <Group key={index} gap={5} wrap="nowrap">
                  {index > 0 && <Text c="dimmed" size="xs">→</Text>}
                  <Text size="sm" fw={600} c={block.blockId === expected.blockId ? "teal" :
                    block.blockId === trip.blockId ? "red" : "var(--mantine-color-text)"}>
                    {label(block.blockName, block.blockId, block.sensorAddress)}
                  </Text>
                </Group>
              ))}
            </Group>
          </>}
        </Stack>
      </Paper>
    ))}
    <Text size="sm">{t(trip.expectedBlocks.length ? "ui.reedCheck" : "ui.reedNoTargetHint")}</Text>
  </>;
}

export default function SafetyEmergencyStopDialog() {
  useTranslation();

  const [
    trip,
    setTrip,
  ] =
    useState<
      SafetyEmergencyStopPayload |
      null
    >(null);

  useEffect(
    () =>
      wsClient.on(
        "safetyEmergencyStop",
        data => {
          setTrip(data);
        }
      ),
    []
  );

  const showReedPath = trip?.code === "unexpected_reed_sensor";
  const reasonLabel =
    trip?.code === "target_occupancy_mismatch"
      ? i18next.t("ui.safetyTargetOccupancyMismatch")
      : trip?.code === "unexpected_reed_sensor"
        ? i18next.t(trip.expectedBlocks.length ? "ui.reedOutOfOrder" : "ui.reedNoTarget")
        : trip?.code === "ambiguous_reed_sensor"
          ? i18next.t("ui.safetyAmbiguousReedSensor")
          : i18next.t("ui.safetyUnknownOccupancy");

  const close =
    (): void => {
      setTrip(null);
    };

  return (
    <AppModal
      opened={trip !== null}
      onClose={close}
      title={i18next.t(
        "ui.safetyEmergencyStopTitle"
      )}
      size={showReedPath ? "lg" : "md"}
      centered
      draggable
      closeOnClickOutside={false}
    >
      {trip && (
        <Stack gap="sm">
          <Alert
            color="red"
            icon={
              <IconAlertTriangle
                size={22}
              />
            }
            title={i18next.t(
              "ui.automaticSafetyEmergencyStop"
            )}
          >
            {reasonLabel}
          </Alert>

          {showReedPath ? <ReedTripDetails trip={trip}/> : <>
            <DetailRow
              label={i18next.t(
                "ui.safetyReason"
              )}
              value={trip.reason}
            />

            <DetailRow
              label={i18next.t(
                "ui.safetyExpectedBlocks"
              )}
              value={
                trip.expectedBlocks.length > 0
                  ? trip.expectedBlocks
                      .map(expected =>
                        `${expected.movementName}: #${expected.locoAddress} → ${formatBlockLabel(
                          expected.blockName,
                          expected.blockId
                        )}`
                      )
                      .join(", ")
                  : "—"
              }
            />

            <DetailRow
              label={i18next.t(
                "ui.safetyDetectedBlock"
              )}
              value={
                formatBlockLabel(
                  trip.blockName,
                  trip.blockId
                )
              }
            />

            <DetailRow
              label={i18next.t(
                "ui.safetySensor"
              )}
              value={
                `#${trip.sensorAddress}`
              }
            />

            {trip.expectedLocoAddress !==
              null && (
              <DetailRow
                label={i18next.t(
                  "ui.expectedLocomotive"
                )}
                value={
                  `#${trip.expectedLocoAddress}`
                }
              />
            )}

            <DetailRow
              label={i18next.t(
                "ui.activeLocomotives"
              )}
              value={
                trip
                  .activeLocoAddresses
                  .length > 0
                  ? trip
                      .activeLocoAddresses
                      .map(
                        address =>
                          `#${address}`
                      )
                      .join(", ")
                  : "—"
              }
            />

            <DetailRow
              label={i18next.t(
                "ui.affectedMovements"
              )}
              value={
                trip.movementNames.length >
                  0
                  ? trip.movementNames.join(
                      ", "
                    )
                  : "—"
              }
            />

          </>}

          <Group
            justify="space-between"
            align="center"
          >
            <Text
              size="sm"
              c="dimmed"
            >
              {i18next.t(
                "ui.emergencyStopState"
              )}
            </Text>

            <Badge
              color={
                trip.emergencyStopActive
                  ? "red"
                  : "yellow"
              }
              variant={
                trip.emergencyStopActive
                  ? "filled"
                  : "light"
              }
            >
              {trip.emergencyStopActive
                ? i18next.t(
                    "ui.emergencyStopActive"
                  )
                : i18next.t(
                    "ui.emergencyStopCouldNotBeConfirmed"
                  )}
            </Badge>
          </Group>

          <Text
            size="xs"
            c="dimmed"
          >
            {i18next.t(
              "ui.safetyEmergencyStopHint"
            )}
          </Text>

          <Button
            color="red"
            onClick={close}
          >
            {i18next.t(
              "ui.acknowledge"
            )}
          </Button>
        </Stack>
      )}
    </AppModal>
  );
}
