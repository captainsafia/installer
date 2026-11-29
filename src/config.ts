import type { AppEnvironment } from "./github-app";

export interface Config {
  host: string;
  port: number;
  user: string;
  token: string;
  app?: AppEnvironment;
}

export const defaultConfig: Config = {
  host: "",
  port: 3000,
  user: "captainsafia",
  token: "",
};

export function loadConfigFromEnv(): Config {
  return {
    app: {
      GITHUB_APP_ID: process.env.GITHUB_APP_ID,
      GITHUB_APP_INSTALLATION_ID: process.env.GITHUB_APP_INSTALLATION_ID,
      GITHUB_APP_REPOSITORY_ID: process.env.GITHUB_APP_REPOSITORY_ID,
      GITHUB_APP_PRIVATE_KEY: process.env.GITHUB_APP_PRIVATE_KEY,
    },
    host: process.env.HTTP_HOST || defaultConfig.host,
    port: parseInt(process.env.PORT || String(defaultConfig.port), 10),
    user: process.env.USER || defaultConfig.user,
    token: process.env.GITHUB_TOKEN || process.env.GH_TOKEN || defaultConfig.token,
  };
}
