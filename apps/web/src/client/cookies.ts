/** Sign-in cookies that page scripts cannot read. */
export const cookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  path: "/",
  secure: Boolean(process.env.VERCEL),
} as const;
