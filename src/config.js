export function getPort(environment = process.env) {
  const rawPort = environment.PORT;
  if (rawPort === undefined || String(rawPort).trim() === "") {
    return 3000;
  }

  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return 3000;
  }
  return port;
}

export function loadConfig(environment = process.env) {
  return { port: getPort(environment) };
}

export const config = loadConfig();
export default config;
