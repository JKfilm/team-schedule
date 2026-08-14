export type AppUser = { id: string; name: string; avatar: string; mobile?: string };

declare global {
  interface Window {
    dd?: {
      env?: { platform?: string };
      runtime?: { permission?: { requestAuthCode?: (options: { corpId: string; onSuccess: (result: { code: string }) => void; onFail: (error: unknown) => void }) => void } };
    };
  }
}

function loadDingTalkBridge() {
  if (window.dd) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-dingtalk-bridge]');
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("bridge load failed")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://g.alicdn.com/dingding/dingtalk-jsapi/3.1.0/dingtalk.open.js";
    script.async = true;
    script.dataset.dingtalkBridge = "true";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("bridge load failed"));
    document.head.appendChild(script);
  });
}

function requestAuthCode(corpId: string) {
  return new Promise<string>((resolve, reject) => {
    const request = window.dd?.runtime?.permission?.requestAuthCode;
    if (!request) return reject(new Error("当前环境不支持钉钉免登"));
    request({ corpId, onSuccess: ({ code }) => resolve(code), onFail: reject });
  });
}

export async function signInWithDingTalk(): Promise<AppUser | null> {
  const configResponse = await fetch("/api/auth/dingtalk");
  const config = await configResponse.json() as { enabled: boolean; corpId: string };
  if (!config.enabled || !config.corpId) return null;

  await loadDingTalkBridge();
  const code = await requestAuthCode(config.corpId);
  const response = await fetch("/api/auth/dingtalk", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ authCode: code }),
  });
  const result = await response.json() as { user?: AppUser; error?: string };
  if (!response.ok || !result.user) throw new Error(result.error || "钉钉免登失败");
  return result.user;
}
