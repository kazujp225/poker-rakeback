async function test(email: string) {
  const baseUrl = "https://poker-rakeback.onrender.com";
  console.log(`\nTesting production login for ${email}...`);

  // 1. Get CSRF Token
  const csrfRes = await fetch(`${baseUrl}/api/auth/csrf`);
  const csrfData = await csrfRes.json() as { csrfToken: string };
  const csrfToken = csrfData.csrfToken;
  
  const getCookies = (res: Response) => {
    return res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  };
  const initialCookies = getCookies(csrfRes);

  const cookieMap = new Map<string, string>();
  for (const c of initialCookies) {
    const part = c.split(";")[0];
    const idx = part.indexOf("=");
    if (idx !== -1) {
      const name = part.substring(0, idx);
      const value = part.substring(idx + 1);
      cookieMap.set(name, value);
    }
  }
  const cookieHeader = Array.from(cookieMap.entries()).map(([k, v]) => `${k}=${v}`).join("; ");

  // 2. POST to callback
  const body = new URLSearchParams({
    email,
    password: "password123",
    csrfToken,
    json: "true"
  });

  const loginRes = await fetch(`${baseUrl}/api/auth/callback/credentials`, {
    method: "POST",
    body: body,
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Cookie": cookieHeader
    },
    redirect: "manual"
  });

  console.log("Login Status:", loginRes.status);
  console.log("Location:", loginRes.headers.get("Location"));
  const loginCookies = getCookies(loginRes);
  
  // 3. Session Check
  for (const c of loginCookies) {
    const part = c.split(";")[0];
    const idx = part.indexOf("=");
    if (idx !== -1) {
      const name = part.substring(0, idx);
      const value = part.substring(idx + 1);
      cookieMap.set(name, value);
    }
  }
  const finalCookieHeader = Array.from(cookieMap.entries()).map(([k, v]) => `${k}=${v}`).join("; ");

  const sessionRes = await fetch(`${baseUrl}/api/auth/session`, {
    headers: {
      "Cookie": finalCookieHeader
    }
  });
  const session = await sessionRes.json();
  console.log("Session Result:", JSON.stringify(session, null, 2));
}

test("staff@metrocard.ph").catch(console.error);
