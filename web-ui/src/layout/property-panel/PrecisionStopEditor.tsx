import { useEffect, useState } from "react";
import { useLocoImageMirrored } from "@/hooks/useLocoImageMirrored";
import { useTranslation } from "react-i18next";
import { Alert, Button, Card, Group, NumberInput, Select, Slider, Stack, Text } from "@mantine/core";
import { IconRulerMeasure } from "@tabler/icons-react";
import AppModal from "@/components/common/AppModal";
import type { Loco } from "@domain/types";
import type { PrecisionStopDto } from "@domain/layout/layoutDto";
import { defaultStops, stopDrawing, stopGeometry, stopLimits } from "@domain/precisionStops";
import type { BlockElement } from "@/models/editor/elements/BlockElement";
import type { LayoutView } from "@/models/editor/core/LayoutView";
import { createCurrentClientLayoutSnapshot } from "@/services/clientRouteGraphCache";

const directions = ["forward", "reverse"] as const;
type Props = { block: BlockElement; layout: LayoutView; locos: Loco[]; before: () => void; changed: () => void };

const fallbackEngine = { src: "/images/bobo.png", ratio: 113 / 44 };

function usePreviewEngine(source?: string) {
  const [loaded, setLoaded] = useState<typeof fallbackEngine>();
  const src = source?.trim();
  useEffect(() => {
    setLoaded(undefined);
    if (!src || src === fallbackEngine.src) return;
    const image = new Image();
    image.onload = () => {
      if (image.naturalWidth && image.naturalHeight) {
        setLoaded({ src, ratio: image.naturalWidth / image.naturalHeight });
      }
    };
    image.src = src;
    return () => { image.onload = null; };
  }, [src]);
  return loaded && loaded.src === src ? loaded : fallbackEngine;
}

function dimensions(loco?: Loco) {
  return [loco?.locomotiveLengthMm ?? 0, loco?.wagonsLengthMm ?? 0, loco?.trainClearanceMarginMm ?? 30] as const;
}

function StopRow({ reverse, length, loco, stop, update, sprite, mirrored }: {
  sprite: typeof fallbackEngine; mirrored: boolean;
  reverse: boolean; length: number; loco: Loco | undefined; stop: PrecisionStopDto;
  update: (next: PrecisionStopDto) => void;
}) {
  const { t } = useTranslation();
  const [engine, wagons, margin] = dimensions(loco);
  const train = engine + wagons;
  const limits = stopLimits(length, engine, wagons, margin);
  const { min, max, fits, accepts } = limits;
  const valid = accepts(stop);
  const clamp = (value: number) => fits && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
  const offset = clamp(stop.offsetMm);
  const pos = stopGeometry(length, train, margin, { ...stop, offsetMm: offset });
  const manual = stop.anchor === "front" || stop.anchor === "rear";
  const rear = stop.anchor === "rear";
  const direction = t(reverse ? "precisionAuto.reverse" : "precisionAuto.forward");
  const side = rear ? t("stopPoint.fromEntry") : t("stopPoint.fromExit");
  const engineRight = loco?.trainConsistMode !== "push";
  const engineRatio = sprite.ratio;
  const wagonRatio = wagons > 0 ? 264 / 40 : 0;
  const { left, right, height } = stopDrawing(length, train, pos.rearGap, reverse, engineRatio, wagonRatio);
  const mark = stop.anchor === "center" ? (left + right) / 2 : reverse === rear ? right : left;
  const engineWidth = height * engineRatio;
  const wagonWidth = height * wagonRatio;
  const engineX = left + (engineRight ? wagonWidth : 0);
  const color = pos.fits ? "#16a98c" : "#f05b56";
  const leftGap = reverse ? pos.frontGap : pos.rearGap;
  const rightGap = reverse ? pos.rearGap : pos.frontGap;
  const gap = (mm: number) => Number(mm.toFixed(2)) + " mm";
  const change = (offsetMm: number) => update({ ...stop, offsetMm });
  const sliderDistance = (mm: number) => reverse === rear ? min + max - mm : mm;
  return <Card style={{ flexShrink: 0 }} withBorder p="sm" radius="md">
    <Group justify="space-between" gap="xs">
      <Text fw={700} c="blue">{reverse ? "← " : ""}{direction}{reverse ? "" : " →"}</Text>
      <Select size="xs" w={215} allowDeselect={false} aria-label={direction}
        data={["auto","center","front","rear"].map(value => ({ value, label: t("stopPoint." + value) }))}
        value={stop.anchor} onChange={value => {
          if (!value) return;
          const distance = value === "rear" ? pos.rearGap : pos.frontGap;
          update({ anchor: value as PrecisionStopDto["anchor"], offsetMm: clamp(distance) });
        }} />
      <NumberInput style={{ visibility: manual ? "visible" : "hidden" }} disabled={!manual || !fits} size="xs" w={118} aria-label={side} suffix=" mm"
        min={fits ? min : 0} max={fits ? max : 0} clampBehavior="none" error={manual && !valid}
        allowNegative={false} decimalScale={2} value={Number.isFinite(stop.offsetMm) ? stop.offsetMm : ""}
        onChange={v => change(typeof v === "number" ? v : NaN)} />
    </Group>
    <div style={{ visibility: length > 1 && engine > 1 ? "visible" : "hidden" }}>
      <svg viewBox="0 0 740 143" width="100%" style={{ display: "block" }} role="img" aria-label={direction + " · " + gap(length)}>
        <rect x={70} y={32} width={600} height={81} rx={4} fill="#3888dd" opacity=".09"/>
        <path d="M70 27V116 M670 27V116" stroke="currentColor" opacity=".65" strokeWidth={2} strokeDasharray="5 4"/>
        <path d="M12 92H728" stroke="#967858" strokeWidth={10} strokeDasharray="3 9"/>
        <path d="M12 89H728 M12 95H728" stroke="#8394a7" strokeWidth={2}/>
        <g fill="currentColor" textAnchor="middle" fontSize={14}>
          <text x={75} y={19}>{t(reverse ? "stopPoint.exit" : "stopPoint.entry")}</text>
          <text x={665} y={19}>{t(reverse ? "stopPoint.entry" : "stopPoint.exit")}</text>
          <text x={370} y={19} fontWeight={700}>{gap(length)}</text>
          <text x={100} y={135} fill={leftGap < margin/2 ? "#f05b56" : "currentColor"}>{gap(leftGap)}</text>
          <text x={640} y={135} fill={rightGap < margin/2 ? "#f05b56" : "currentColor"}>{gap(rightGap)}</text>
          <text x={370} y={135}>{t("stopPoint.train")} · {gap(train)}</text>
        </g>
        <path d={reverse ? "M450 41H290l10 -5m-10 5 10 5" : "M290 41H450l-10 -5m10 5 -10 5"}
          stroke="#3989e8" fill="none" strokeWidth={3}/>
        <rect x={left} y={102} width={right-left} height={8} rx={3} fill={color}/>
        <image href={sprite.src} x={engineX} y={89-height}
          transform={mirrored ? `translate(${2 * engineX + engineWidth} 0) scale(-1 1)` : undefined}
          width={engineWidth} height={height} preserveAspectRatio="xMidYMax meet"/>
        {wagons > 0 && <image href="/images/vagon.png" x={left + (engineRight ? 0 : engineWidth)}
          y={89-height} width={wagonWidth} height={height} preserveAspectRatio="xMidYMax meet"/>}
        <path d={`M70 106H${left} M${right} 106H670 M${left} 100v12 M${right} 100v12`}
          stroke={color} fill="none" strokeWidth={2}/>
        <path d={`M${mark} 51V113`} stroke="#e8590c" strokeWidth={3}/>
        <path d={`M${mark-7} 41h14l-7 10Z`} fill="#e8590c"/>
      </svg>
    </div>
    <Stack gap={3} px="xs" pb={5}>
      <Text size="xs" mih="1.55em" c={valid ? "dimmed" : "red"}>
        {!fits ? t("stopPoint.fit", { margin: margin/2 }) : manual ? `${side} · ${min}–${gap(max)}` : null}
      </Text>
      <div style={{ visibility: manual ? "visible" : "hidden" }}>
      <Slider disabled={!fits || min === max} min={min} max={fits && max > min ? max : min + 1}
        step={0.5} precision={2} value={fits ? sliderDistance(offset) : min}
        onChange={v => change(sliderDistance(v))} label={v => gap(sliderDistance(v))} thumbLabel={direction + " · " + side} />
      </div>
    </Stack>
  </Card>;
}

export default function PrecisionStopEditor({block,layout,locos,before,changed}: Props) {
  const { t } = useTranslation();
  const [opened,setOpened] = useState(false);
  const [draft,setDraft] = useState(defaultStops);
  const [locoId,setLocoId] = useState<string|null>(null);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState(false);
  const loco = locos.find(l => l.id === locoId) ?? locos.find(l => l.address === block.locoAddress) ?? locos[0];
  const sprite = usePreviewEngine(opened ? loco?.image : undefined);
  const mirrored = useLocoImageMirrored(loco?.id ?? "");
  const limits = stopLimits(block.length, ...dimensions(loco));
  const invalid = directions.some(d => !limits.accepts(draft[d]));
  async function save() {
    if (invalid || saving) return;
    setSaving(true);
    setError(false);
    try {
      const snapshot = createCurrentClientLayoutSnapshot(layout);
      const target = snapshot.layers?.flatMap(l => l.elements ?? []).find(el => el.id === block.id && el.type === "trackblock");
      if (!target) throw Error();
      target.precisionStops = draft;
      const response = await fetch("/api/layout", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(snapshot)});
      if (!response.ok) throw Error();
      before();
      block.precisionStops = structuredClone(draft);
      changed();
      setOpened(false);
    } catch { setError(true); }
    finally { setSaving(false); }
  }
  return <>
    <Button fullWidth size="xs" variant="light" leftSection={<IconRulerMeasure size={16}/>} mb="sm"
      onClick={() => {setLocoId(null); setError(false); setDraft({...defaultStops(), ...block.precisionStops}); setOpened(true);}}>
      {t("stopPoint.title")}
    </Button>
    <AppModal opened={opened} onClose={() => !saving && setOpened(false)} centered draggable size="lg"
      styles={{
        content: { height: "min(46rem, 94dvh)", display: "flex", flexDirection: "column" },
        body: { display: "flex", flexDirection: "column", flex: 1, minHeight: 0 },
      }}
      closeOnClickOutside={false} title={t("stopPoint.title") + " · " + block.name + " · " + block.length + " mm"}>
      <Stack gap="sm" style={{ overflowY: "auto", scrollbarGutter: "stable", flex: 1, minHeight: 0 }}>
        <Select label={t("stopPoint.preview")} value={loco?.id ?? null} searchable allowDeselect={false}
          data={locos.map(l => ({ value:l.id, label:l.name + " · #" + l.address }))} onChange={setLocoId}/>
        <Text size="xs" c="dimmed">{t("stopPoint.hint")}</Text>
        {block.length <= 1 && <Alert color="red">{t("precisionAuto.block_size")}</Alert>}
        {!limits.validTrain && <Alert color="orange">{t("precisionAuto.train_size")}</Alert>}
        {directions.map(dir => <StopRow key={dir} reverse={dir==="reverse"} length={block.length} loco={loco}
          sprite={sprite} mirrored={mirrored}
          stop={draft[dir]} update={stop=>setDraft(old=>({...old,[dir]:stop}))}/>)}
        {error && <Alert color="red">{t("stopPoint.failed")}</Alert>}
      </Stack>
      <Group justify="flex-end" pt="sm" style={{ flexShrink: 0 }}>
          <Button variant="default" disabled={saving} onClick={()=>setOpened(false)}>{t("stopPoint.cancel")}</Button>
          <Button disabled={invalid} loading={saving} onClick={()=>void save()}>{t("stopPoint.save")}</Button>
      </Group>
    </AppModal>
  </>;
}
