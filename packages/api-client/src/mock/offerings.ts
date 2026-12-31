import type { Offering, RatePoint } from "../types";

const OBSERVED = "2026-11-17T21:12:40.208908Z";

function rate(amount: string, unit: string, usd: string): RatePoint {
  return {
    amount,
    currency: "wei",
    unit,
    price_usd: usd,
    source: "orchestrator",
    observed_at: OBSERVED,
    observed_by: "orchestrator",
  };
}

function offering(
  app: string,
  modes: Offering["modes"],
  unit: string,
  low: [string, string],
  high: [string, string],
  runners: number,
  ready: number,
): Offering {
  return {
    app,
    modes,
    rate_low: rate(low[0], unit, low[1]),
    rate_high: rate(high[0], unit, high[1]),
    rate_status: "ok",
    stale: false,
    runner_count: runners,
    ready_count: ready,
    observed_at: OBSERVED,
  };
}

/** Same shape as live `GET /v1/offerings`. Names follow docs/research/capabilities-and-discovery.md. */
export const MOCK_OFFERINGS: Offering[] = [
  offering("text-to-video", ["single-shot"], "fixed", ["222737699129600", "0.4"], ["334106548694400", "0.6"], 6, 5),
  offering("image-to-video", ["single-shot"], "fixed", ["194895486738400", "0.35"], ["278422123912000", "0.5"], 5, 4),
  offering("text-to-image", ["single-shot"], "fixed", ["5568442478240", "0.01"], ["16705327434720", "0.03"], 9, 9),
  offering("image-edit", ["single-shot"], "fixed", ["11136884956480", "0.02"], ["22273769912960", "0.04"], 4, 4),
  offering("live-video-to-video", ["persistent"], "seconds", ["1546789577", "0.0000028"], ["2320184366", "0.0000042"], 3, 2),
  offering("live-avatar", ["persistent"], "seconds", ["2320184366", "0.0000042"], ["3093579154", "0.0000056"], 2, 2),
  offering("text-to-speech", ["single-shot"], "fixed", ["2784221239120", "0.005"], ["5568442478240", "0.01"], 4, 4),
  offering("music", ["single-shot"], "fixed", ["27842212391200", "0.05"], ["55684424782400", "0.1"], 2, 2),
  offering("chat", ["single-shot"], "fixed", ["556844247824", "0.001"], ["2784221239120", "0.005"], 8, 8),
  offering("video-understanding", ["single-shot"], "seconds", ["773394788", "0.0000014"], ["1546789577", "0.0000028"], 3, 3),
  offering("transcription", ["single-shot"], "seconds", ["386697394", "0.0000007"], ["773394788", "0.0000014"], 5, 5),
  offering("video-transcode", ["single-shot"], "seconds", ["193348697", "0.00000035"], ["386697394", "0.0000007"], 7, 7),
  offering("live-transcode", ["persistent"], "seconds", ["193348697", "0.00000035"], ["386697394", "0.0000007"], 6, 6),
  offering("live-delivery", ["persistent"], "seconds", ["96674348", "0.00000018"], ["193348697", "0.00000035"], 4, 4),
  // Hosted model endpoints as the control center lists them: sessions, at one price.
  offering("storyboard/fal-flux-schnell", ["persistent"], "fixed", ["476737024392", "0.0008"], ["476737024392", "0.0008"], 21, 21),
  offering("storyboard/fal-grok-imagine-lite-t2v", ["persistent"], "fixed", ["11918425609800", "0.02"], ["11918425609800", "0.02"], 21, 21),
  offering("storyboard/fal-grok-imagine-lite-i2v", ["persistent"], "fixed", ["5959212804900", "0.01"], ["5959212804900", "0.01"], 21, 21),
  offering("storyboard/fal-grok-imagine-video-t2v", ["persistent"], "fixed", ["83428979268600", "0.14"], ["83428979268600", "0.14"], 21, 21),
  offering("storyboard/fal-ray-32-t2v", ["persistent"], "fixed", ["178776384147000", "0.3"], ["178776384147000", "0.3"], 21, 21),
  offering("storyboard/fal-wan-22-5b-t2v", ["persistent"], "fixed", ["89388192073500", "0.15"], ["89388192073500", "0.15"], 21, 21),
  // Hosted models sold by size: one offering for each, at its own price.
  ...sizes("storyboard/fal-kling-o3-t2v", { "480p5s": 0.22, "720p5s": 0.31, "720p10s": 0.41, "1080p5s": 0.5 }),
  ...sizes("storyboard/fal-kling-o3-i2v", { "480p5s": 0.22, "720p5s": 0.31, "720p10s": 0.41 }),
  ...sizes("storyboard/fal-seedance-25-ref2v", { "480p5s": 0.18, "720p5s": 0.27, "1080p5s": 0.44 }),
  ...sizes("storyboard/fal-pixverse-ref2v", { "540p5s": 0.12, "720p5s": 0.16, "1080p8s": 0.36 }),
  ...sizes("storyboard/fal-minimax-h3-t2v", { "768p5s": 0.3, "768p8s": 0.48, "768p10s": 0.6 }),
  ...sizes("storyboard/fal-kling-45-t2v", { "480p3s": 0.147, "480p5s": 0.245, "480p7s": 0.343, "480p10s": 0.49, "1080p4s": 0.788, "1080p6s": 1.182, "1080p13s": 2.561, "1080p15s": 2.955 }),
  ...sizes("storyboard/fal-kling-45-i2v", { "480p3s": 0.147, "480p5s": 0.245, "480p7s": 0.343, "480p10s": 0.49, "1080p4s": 0.788, "1080p6s": 1.182, "1080p13s": 2.561, "1080p15s": 2.955 }),
  ...sizes("storyboard/fal-muse-video-2-t2v", { "7s": 0.56, "10s": 0.8, "13s": 1.04, "15s": 1.2 }),
  ...sizes("storyboard/fal-muse-video-2-i2v", { "7s": 0.56, "10s": 0.8, "13s": 1.04, "15s": 1.2 }),
  ...sizes("storyboard/fal-happywan-t2v", { "480p2s": 0.1, "480p5s": 0.25, "480p7s": 0.35, "480p13s": 0.65, "720p5s": 0.5, "720p13s": 1.3, "1080p4s": 0.8, "1080p8s": 1.6, "1080p11s": 2.2, "1080p15s": 3 }),
  ...sizes("storyboard/fal-happywan-i2v", { "480p2s": 0.1, "480p5s": 0.25, "480p7s": 0.35, "480p13s": 0.65, "720p5s": 0.5, "720p13s": 1.3, "1080p4s": 0.8, "1080p8s": 1.6, "1080p11s": 2.2, "1080p15s": 3 }),
  ...sizes("storyboard/fal-pixverse-v7-t2v", { "480p3s": 0.10656, "480p5s": 0.1776, "480p7s": 0.24864, "480p13s": 0.46176, "720p8s": 0.56832, "720p15s": 1.0656, "1080p10s": 1.4208 }),
  ...sizes("storyboard/fal-veo-t2v", { "720p4s": 0.6, "4k4s": 1.4, "4k6s": 2.1, "4k8s": 2.8 }),
  ...sizes("storyboard/fal-seedance-26-t2v", { "720p4s": 1.964946, "720p7s": 3.438655, "720p9s": 4.421128, "720p12s": 5.894838 }),
  ...sizes("storyboard/fal-pixverse-transition", { "2s": 0.1, "3s": 0.15, "540p2s": 0.08, "540p9s": 0.36, "1080p3s": 0.285, "1080p5s": 0.475, "720p12s": 0.6, "1080p11s": 1.045, "1080p15s": 1.425 }),
  // The two that change a video, at the sizes and prices the network listed on 31 December 2026.
  ...sizes("storyboard/fal-happywan-edit", { "480p3s": 0.15, "480p11s": 0.55, "480p15s": 0.75, "720p1s": 0.1, "720p3s": 0.3, "720p13s": 1.3, "720p21s": 2.1, "720p27s": 2.7, "1080p2s": 0.4, "1080p5s": 1, "1080p8s": 1.6, "1080p17s": 3.4, "1080p22s": 4.4, "1080p28s": 5.6, "1080p30s": 6 }),
  ...sizes("storyboard/fal-h3-max-recast", { "768p1s": 0.3, "768p2s": 0.6, "768p5s": 1.5, "1080p1s": 0.45, "1080p2s": 0.9, "1080p5s": 2.25, "1080p6s": 2.7, "1080p8s": 3.6, "1080p12s": 5.4, "1080p15s": 6.75 }),
  ...sizes("storyboard/fal-flux-dev", { "1mp": 0.01, "4mp": 0.03, "8mp": 0.05 }),
  ...sizes("storyboard/fal-kontext-edit", { "1mp": 0.04, "4mp": 0.08 }),
];

function sizes(model: string, prices: Record<string, number>): Offering[] {
  return Object.entries(prices).map(([size, usd]) => {
    const price: [string, string] = [String(Math.round(usd * 5.959e14)), String(usd)];
    return offering(`${model}--${size}`, ["persistent"], "fixed", price, price, 21, 21);
  });
}

/** What the network is paid for one sample job, in dollars. One priced by time runs for twelve seconds. */
export function sampleCost(app: string): number {
  const rate = MOCK_OFFERINGS.find((offering) => offering.app === app)?.rate_low;
  const low = Number(rate?.price_usd ?? 0.01);
  return rate?.unit === "seconds" ? low * 12 : low;
}
