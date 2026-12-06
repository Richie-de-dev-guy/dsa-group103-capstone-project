export class Router {
  #routes = [];

  add(method, path, handler) {
    if (typeof method !== "string" || method.trim() === "") {
      throw new TypeError("Route method must be a non-empty string");
    }
    if (typeof path !== "string" || !path.startsWith("/")) {
      throw new TypeError("Route path must start with '/'");
    }
    if (typeof handler !== "function") {
      throw new TypeError("Route handler must be a function");
    }

    this.#routes.push({
      method: method.toUpperCase(),
      path,
      handler,
    });
    return this;
  }

  addRoute(method, path, handler) {
    return this.add(method, path, handler);
  }

  get(path, handler) {
    return this.add("GET", path, handler);
  }

  post(path, handler) {
    return this.add("POST", path, handler);
  }

  put(path, handler) {
    return this.add("PUT", path, handler);
  }

  patch(path, handler) {
    return this.add("PATCH", path, handler);
  }

  delete(path, handler) {
    return this.add("DELETE", path, handler);
  }

  match(method, path) {
    const requestMethod = typeof method === "string" ? method.toUpperCase() : "";
    const pathname = typeof path === "string" ? path.split("?")[0] : "";

    for (const route of this.#routes) {
      if (route.method !== requestMethod) {
        continue;
      }

      const routeParts = route.path.split("/").filter(Boolean);
      const pathParts = pathname.split("/").filter(Boolean);
      if (routeParts.length !== pathParts.length) {
        continue;
      }

      const params = {};
      let matches = true;
      for (let index = 0; index < routeParts.length; index += 1) {
        const routePart = routeParts[index];
        if (routePart.startsWith(":")) {
          const name = routePart.slice(1);
          if (!name) {
            matches = false;
            break;
          }
          try {
            params[name] = decodeURIComponent(pathParts[index]);
          } catch {
            matches = false;
            break;
          }
        } else if (routePart !== pathParts[index]) {
          matches = false;
          break;
        }
      }

      if (matches) {
        return { handler: route.handler, params };
      }
    }

    return null;
  }

  route(method, path) {
    return this.match(method, path);
  }
}

export function createRouter() {
  return new Router();
}

export default Router;
