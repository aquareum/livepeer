"use client";

import { cn } from "@livepeer/ui";
import { useLayoutEffect, useRef, useState } from "react";

/**
 * A photograph drawn through a fragment shader. The still renders straight away; once WebGL has it,
 * a canvas takes over and runs the shader every frame. Visitors who prefer reduced motion, and
 * browsers without WebGL, keep the still. Pauses when hidden or scrolled away, and is kept while another
 * page is open, so coming back to it loads nothing.
 *
 * The shader gets `image` (the photo), `resolution` and `imageSize` in pixels, `time` in seconds,
 * and `paper`: 1 in the light theme, 0 in the dark.
 */
export interface ShaderStillProps {
  src: string;
  fragment: string;
  /** Brightness of the still, matching the shader's exposure. */
  stillBrightness?: number;
  /**
   * Show the still while the canvas starts. Leave on when the shader only animates the photo; turn
   * off when it changes what the photo shows, so the page opens on dark sky and the live picture
   * fades in instead of replacing a different one. The still is shown either way when motion is
   * reduced or WebGL can't run.
   */
  stillWhileLoading?: boolean;
  /** Show the still in the light theme. Off for a night photo that only suits the dark theme. */
  stillInLightTheme?: boolean;
  /**
   * A frame of the shader's own picture, shown in the dark theme while the canvas starts, so the live
   * picture takes over without a step. Used with `stillWhileLoading` off.
   */
  loadingStill?: string;
  className?: string;
}

const VERTEX = `
attribute vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }
`;

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

const MAX_PIXEL_RATIO = 1.5;

interface Picture {
  key: string;
  canvas: HTMLCanvasElement;
  /** Whether the photo has reached the canvas. */
  ready: () => boolean;
  /** Whether the browser has taken its drawing context back, as it may from a page left in the background. */
  lost: () => boolean;
  /** Told once the photo is there, and if the context is lost. */
  listen: (changed: (() => void) | null) => void;
  draw: () => void;
  dispose: () => void;
}

const keyOf = (src: string, fragment: string): string => `${src}\n${fragment}`;

/** Starts a canvas drawing the photo through the shader. Null where WebGL can't. */
function createPicture(src: string, fragmentSource: string): Picture | null {
  const canvas = document.createElement("canvas");
  canvas.className = "absolute inset-0 size-full";
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
  if (!gl) return null;
  const dispose = () => gl.getExtension("WEBGL_lose_context")?.loseContext();
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) {
    dispose();
    return null;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    dispose();
    return null;
  }
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const resolution = gl.getUniformLocation(program, "resolution");
  const imageSize = gl.getUniformLocation(program, "imageSize");
  const time = gl.getUniformLocation(program, "time");
  const paper = gl.getUniformLocation(program, "paper");

  let ready = false;
  let changed: (() => void) | null = null;
  const started = performance.now();
  // Start somewhere in the slow cycle, so each load opens on a different moment.
  const offset = (Date.now() / 1000) % 10_000;

  const image = new Image();
  image.decoding = "async";
  image.onload = () => {
    if (gl.isContextLost()) return;
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    gl.uniform2f(imageSize, image.naturalWidth, image.naturalHeight);
    ready = true;
    changed?.();
  };
  image.src = src;
  canvas.addEventListener("webglcontextlost", () => changed?.());

  return {
    key: keyOf(src, fragmentSource),
    canvas,
    ready: () => ready && !gl.isContextLost(),
    lost: () => gl.isContextLost(),
    listen: (listener) => {
      changed = listener;
    },
    draw: () => {
      const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
      const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
      gl.uniform2f(resolution, width, height);
      gl.uniform1f(time, offset + (performance.now() - started) / 1000);
      // 1 in the light theme, so a shader can draw for a pale page instead of a dark one.
      gl.uniform1f(paper, document.documentElement.dataset.theme === "light" ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose,
  };
}

/**
 * The last picture taken off the page. Whoever comes back to it finds it still going, and not loaded and
 * started again. One is kept, and nothing draws it while it is off the page.
 */
let kept: Picture | null = null;

const isKept = (src: string, fragment: string): boolean => kept !== null && kept.key === keyOf(src, fragment) && kept.ready();

function takePicture(src: string, fragment: string): Picture | null {
  const found = kept;
  kept = null;
  if (found && found.key === keyOf(src, fragment) && !found.lost()) return found;
  found?.dispose();
  return createPicture(src, fragment);
}

function keepPicture(picture: Picture): void {
  picture.listen(null);
  picture.canvas.remove();
  kept?.dispose();
  kept = picture;
}

export function ShaderStill({ src, fragment, stillBrightness = 1, stillWhileLoading = true, stillInLightTheme = true, loadingStill, className }: ShaderStillProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  // A picture kept from before is there from the first paint, without fading in again.
  const [live, setLive] = useState(() => isKept(src, fragment));
  const [failed, setFailed] = useState(false);

  // Before the browser paints, so that a kept picture is never missing from a frame.
  useLayoutEffect(() => {
    const holder = frameRef.current;
    if (!holder) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduceMotion.matches) {
      setLive(false);
      return;
    }
    const picture = takePicture(src, fragment);
    if (!picture) {
      setFailed(true);
      return;
    }
    holder.append(picture.canvas);

    let frame = 0;
    let visible = true;
    const loop = () => {
      picture.draw();
      frame = requestAnimationFrame(loop);
    };
    const run = () => {
      cancelAnimationFrame(frame);
      if (picture.ready() && visible && !reduceMotion.matches && document.visibilityState === "visible") frame = requestAnimationFrame(loop);
    };
    const show = () => {
      if (picture.ready()) picture.draw();
      setLive(picture.ready() && !reduceMotion.matches);
      run();
    };
    picture.listen(show);
    show();

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
      run();
    });
    observer.observe(picture.canvas);
    document.addEventListener("visibilitychange", run);
    reduceMotion.addEventListener("change", show);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", run);
      reduceMotion.removeEventListener("change", show);
      keepPicture(picture);
    };
  }, [src, fragment]);

  return (
    <div className={cn("absolute inset-0", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the still, shown at once and kept for reduced motion */}
      <img
        src={src}
        alt=""
        fetchPriority="high"
        className={cn(
          "absolute inset-0 size-full scale-[1.06] object-cover",
          !stillWhileLoading && !failed && "opacity-0 motion-reduce:opacity-100",
          !stillInLightTheme && "light:hidden",
        )}
        style={{ filter: `brightness(${stillBrightness})` }}
      />
      {loadingStill && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- painted before the canvas can start
        <img src={loadingStill} alt="" fetchPriority="high" className="absolute inset-0 size-full scale-[1.06] object-cover light:hidden motion-reduce:hidden" />
      ) : null}
      <div
        ref={frameRef}
        className={cn("absolute inset-0 transition-opacity duration-700 ease-out-expo", live ? "opacity-100" : "opacity-0")}
      />
    </div>
  );
}
