// The Railway project pull request previews run in, apart from any instance (docs/railway.md, "Previews").
// It holds one service, the app, on sample data: no engine, no payment services, no database of its own.
//
// Railway's own PR environments make the previews: the project has them turned on, so each pull request
// against the repository gets a copy of this environment, built from the pull request's branch, with its
// own address, and the copy goes when the pull request is merged or closed. Railway's GitHub app comments
// the address on the pull request. Nothing here or in CI holds a Railway token.
//
//   railway config apply --file .railway/preview.ts   # from a directory linked to the previews project
//
// SESSION_SECRET is set once on the base environment with `railway variable set`; each copy carries it.
import { readFileSync } from "node:fs";
import { defineRailway, github, preserve, project, service } from "railway/iac";

const pins = JSON.parse(readFileSync(new URL("../release.config.json", import.meta.url), "utf8"));

export default defineRailway(() => {
  const app = service("app", {
    // The base builds main. A pull request's copy builds the pull request's branch.
    source: github(`${pins.org}/${pins.repo}`, { branch: "main" }),
    build: { builder: "DOCKERFILE", dockerfilePath: "Dockerfile" },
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
