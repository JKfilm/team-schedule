type DingTalkProfile = {
  unionId?: string;
  openId?: string;
  nick?: string;
  avatarUrl?: string;
  mobile?: string;
};

const JSON_HEADERS = { "content-type": "application/json" };

export async function GET() {
  return Response.json({
    enabled: Boolean(process.env.DINGTALK_CLIENT_ID && process.env.DINGTALK_CLIENT_SECRET),
    corpId: process.env.DINGTALK_CORP_ID || "",
  });
}

export async function POST(request: Request) {
  const { authCode } = await request.json() as { authCode?: string };
  const clientId = process.env.DINGTALK_CLIENT_ID;
  const clientSecret = process.env.DINGTALK_CLIENT_SECRET;

  if (!authCode) return Response.json({ error: "缺少钉钉免登授权码" }, { status: 400 });
  if (!clientId || !clientSecret) {
    return Response.json({ error: "服务端尚未配置钉钉应用凭证" }, { status: 503 });
  }

  const tokenResponse = await fetch("https://api.dingtalk.com/v1.0/oauth2/userAccessToken", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ clientId, clientSecret, code: authCode, grantType: "authorization_code" }),
  });
  const token = await tokenResponse.json() as { accessToken?: string; expireIn?: number; code?: string; message?: string };
  if (!tokenResponse.ok || !token.accessToken) {
    return Response.json({ error: token.message || "钉钉授权码交换失败", detail: token.code }, { status: 502 });
  }

  const profileResponse = await fetch("https://api.dingtalk.com/v1.0/contact/users/me", {
    headers: { "x-acs-dingtalk-access-token": token.accessToken },
  });
  const profile = await profileResponse.json() as DingTalkProfile & { code?: string; message?: string };
  if (!profileResponse.ok) {
    return Response.json({ error: profile.message || "读取钉钉用户资料失败", detail: profile.code }, { status: 502 });
  }

  return Response.json({
    user: {
      id: profile.unionId || profile.openId || "dingtalk-user",
      name: profile.nick || "钉钉用户",
      avatar: profile.avatarUrl || "",
      mobile: profile.mobile || "",
    },
  });
}
