import { createHash } from "node:crypto";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// Writes one build id into <meta name="build">: a hash of every output file.
// The app shows it as its build label, and publish.sh waits for it on the live page.
function buildId(): Plugin {
  return {
    name: "ghp-build-id",
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        if (!ctx.bundle) return html;
        const hash = createHash("sha256").update(html);
        for (const name of Object.keys(ctx.bundle).sort()) {
          const out = ctx.bundle[name];
          hash
            .update(name)
            .update(out.type === "chunk" ? out.code : out.source);
        }
        return html.replace(
          '<meta name="build" content="dev">',
          `<meta name="build" content="${hash.digest("hex").slice(0, 8)}">`,
        );
      },
    },
  };
}

// Pages on this computer stay silent, so tests never disturb anyone. Add ?sound=1 to hear one.
// The sound still runs and can be measured: only the last step to the speakers is cut. The live page is untouched.
const QUIET = `(() => {
  if (!["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) || new URLSearchParams(location.search).has("sound")) return;
  window.__quiet = true;
  const connect = AudioNode.prototype.connect, ends = new WeakMap();
  AudioNode.prototype.connect = function (to, ...rest) {
    if (!(to instanceof AudioDestinationNode) || this.context instanceof OfflineAudioContext) return connect.call(this, to, ...rest);
    let end = ends.get(this.context);
    if (!end) { end = this.context.createGain(); end.gain.value = 0; connect.call(end, to); ends.set(this.context, end); }
    connect.call(this, end, ...rest);
    return to;
  };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { this.muted = true; return play.call(this); };
  if ("speechSynthesis" in window) SpeechSynthesis.prototype.speak = (say) => {
    setTimeout(() => say.dispatchEvent(new Event("start")), 0);
    setTimeout(() => say.dispatchEvent(new Event("end")), 300);
  };
})()`;

function quietTests(): Plugin {
  return {
    name: "quiet-tests",
    transformIndexHtml: () => [
      { tag: "script", children: QUIET, injectTo: "head-prepend" },
    ],
  };
}

export default defineConfig({
  base: "./", // relative URLs: works under /<repo>/ and survives a rename
  build: { outDir: "docs" }, // Pages serves main /docs; commit docs/
  plugins: [react(), quietTests(), buildId()],
});
