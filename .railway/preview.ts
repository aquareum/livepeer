// The Railway project pull request previews run in, apart from any instance (docs/railway.md, "Previews").
// It holds one service, the app, on sample data: no engine, no payment services, no database of its own.
// This file describes its base environment; .github/workflows/preview.yml copies that environment for each
// pull request with the pull request's own image, and deletes the copy when the pull request closes.
//
//   railway config apply --file .railway/preview.ts   # from a directory linked to the previews project
//
// SESSION_SECRET is set once on the base environment with `railway variable set`; each copy carries it.
import { readFileSync } from "node:fs";
import { defineRailway, image, preserve, project, service } from "railway/iac";

const pins = JSON.parse(readFileSync(new URL("../release.config.json", import.meta.url), "utf8"));

export default defineRailway(() => {
  const app = service("app", {
    // The base runs main's image. A pull request's copy runs `livepeer:pr-<number>`.
    source: image(`${pins.registry}/${pins.org}/livepeer:${pins.version}`),
    healthcheck: "/api/health",
    // A preview sleeps when nobody has looked at it for a while, and wakes on the next request.
    deploy: { sleepApplication: true },
    env: {
      PORT: "3000",
      INSTANCE_CONFIG: "/app/presets/full.json",
      MOCK_ONLY: "1",
      // The test sign-in, so a reviewer can open every screen. It signs anyone in as a sample user or the
      // sample operator, on sample data, at an address nobody is given but the pull request.
      ALLOW_TEST_SIGN_IN: "1",
      SESSION_SECRET: preserve(),
    },
  });
  return project("livepeer-previews", { resources: [app] });
});
