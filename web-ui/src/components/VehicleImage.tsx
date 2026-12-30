import { useEffect, useState } from "react";
import { vehicleBounds, type VehicleBounds } from "@domain/vehicleBounds";

type Frame = VehicleBounds & { sourceWidth: number; sourceHeight: number };
const frames = new Map<string, Promise<Frame | null>>();

function measure(src: string) {
  const cached = frames.get(src);
  if (cached) return cached;
  const image = new Image();
  image.src = src;
  const frame = image.decode().then(() => {
    // Limit pixel reads for full-resolution uploads. Render the original with an SVG viewBox.
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1024 / Math.max(image.naturalWidth, image.naturalHeight));
    const sourceWidth = canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    const sourceHeight = canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(image, 0, 0, sourceWidth, sourceHeight);
    const pixels = ctx.getImageData(0, 0, sourceWidth, sourceHeight);
    return { ...vehicleBounds(pixels.data, sourceWidth, sourceHeight), sourceWidth, sourceHeight };
  }).catch(() => null);
  if (frames.size >= 128) frames.delete(frames.keys().next().value!);
  frames.set(src, frame);
  return frame;
}

type Props = { src: string } & (
  | { alt: string; trackY?: never }
  | { trackY: number; left: number; width: number; maxHeight: number; alt?: never }
);

export default function VehicleImage(props: Props) {
  const { src } = props;
  const [measured, setMeasured] = useState<{ src: string; frame: Frame | null }>();
  useEffect(() => {
    let active = true;
    void measure(src).then(frame => { if (active) setMeasured({ src, frame }); });
    return () => { active = false; };
  }, [src]);
  const frame = measured?.src === src ? measured.frame : null;
  const viewBox = frame ? [frame.x, frame.y, frame.width, frame.height].join(" ") : "0 0 1 1";
  const image = <image href={src} width={frame?.sourceWidth ?? 1} height={frame?.sourceHeight ?? 1}
    preserveAspectRatio={frame ? "none" : "xMidYMax meet"} />;
  if (props.trackY === undefined) {
    return <svg viewBox={viewBox} role="img" aria-label={props.alt}>{image}</svg>;
  }
  const height = frame ? Math.min(props.maxHeight, props.width * frame.height / frame.width) : props.maxHeight;
  return <svg x={props.left} y={props.trackY - height} width={props.width} height={height}
    viewBox={viewBox} overflow="hidden" preserveAspectRatio="none">{image}</svg>;
}
