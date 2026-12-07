
export class Router {
  #routes = [];

  get(path, handler) {
    this.#add("GET", path, handler);
  }

  post(path, handler) {
    this.#add("POST", path, handler);
  }

  #add(method, path, handler) {
    const segments = path.split("/").filter(Boolean);

    this.#routes.push({
      method,
      path,
      segments,
      handler,
    });
  }

  match(method, pathname) {
    const requestSegments = pathname.split("/").filter(Boolean);

    for (const route of this.#routes) {
      if (route.method !== method) continue;
      if (route.segments.length !== requestSegments.length) continue;

      const params = {};
      let matches = true;

      for (let index = 0; index < route.segments.length; index += 1) {
        const routeSegment = route.segments[index];
        const requestSegment = requestSegments[index];

        if (routeSegment.startsWith(":")) {
          try {
            params[routeSegment.slice(1)] = decodeURIComponent(requestSegment);
          } catch {
            matches = false;
            break;
          }
        } else if (routeSegment !== requestSegment) {
          matches = false;
          break;
        }
      }

      if (matches) {
        return {
          handler: route.handler,
          params,
        };
      }
    }

    return null;
  }
}

export default Router;
