import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { compare, hashSync } from "bcryptjs";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { decryptField } from "@/lib/security/crypto";
import {
  clearLoginFails,
  failLogin,
  loginBlocked,
} from "@/lib/security/rateLimit";
import { authConfig } from "./auth.config";

const DUMMY_HASH = hashSync("timing-pad-not-a-real-password", 12);

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, request) {
        const email = String(credentials?.email || "")
          .toLowerCase()
          .trim();
        const password = String(credentials?.password || "");
        const ip =
          request?.headers?.get?.("x-forwarded-for")?.split(",")[0]?.trim() ||
          request?.headers?.get?.("x-real-ip") ||
          "unknown";

        if (!email || !password) return null;
        if (loginBlocked(ip, email)) return null;

        const user = db
          .select()
          .from(users)
          .where(eq(users.email, email))
          .get();

        const hash = user?.passwordHash || DUMMY_HASH;
        const valid = await compare(password, hash);
        if (!user || !valid) {
          failLogin(ip, email);
          return null;
        }

        clearLoginFails(ip, email);
        return {
          id: user.id,
          name: decryptField(user.name),
          email: user.email,
          locale: user.locale,
          role: user.role || "user",
          sessionVersion: user.sessionVersion || "1",
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id;
        token.locale = user.locale ?? "ru";
        token.role = user.role ?? "user";
        token.sessionVersion = user.sessionVersion ?? "1";
        if (user.name) token.name = user.name;
      }
      if (trigger === "update" && session) {
        if (session.name) token.name = session.name;
        if (session.locale) token.locale = session.locale;
      }
      if (token.id) {
        const row = db
          .select({
            role: users.role,
            name: users.name,
            locale: users.locale,
            sessionVersion: users.sessionVersion,
          })
          .from(users)
          .where(eq(users.id, String(token.id)))
          .get();
        if (!row) {
          token.id = undefined;
          return token;
        }
        if (String(row.sessionVersion || "1") !== String(token.sessionVersion || "1")) {
          token.id = undefined;
          return token;
        }
        token.role = row.role || "user";
        token.name = decryptField(row.name);
        token.locale = row.locale || "ru";
      }
      return token;
    },
    async session({ session, token }) {
      if (!token.id) {
        return { ...session, user: { ...session.user, id: "" } };
      }
      if (session.user) {
        session.user.id = token.id as string;
        session.user.locale = (token.locale as string) ?? "ru";
        session.user.role = (token.role as string) ?? "user";
        session.user.sessionVersion = (token.sessionVersion as string) ?? "1";
        if (token.name) session.user.name = token.name as string;
      }
      return session;
    },
  },
  secret: process.env.AUTH_SECRET,
});
