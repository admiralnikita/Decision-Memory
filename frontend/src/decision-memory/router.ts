type NavigateOptions = {
  replace?: boolean;
};

export function navigate(to: string, options?: NavigateOptions) {
  const method = options?.replace ? "replaceState" : "pushState";
  window.history[method]({}, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function getCurrentPath() {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}
