import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { authConfig } from "./auth.config";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const email = credentials?.email as string | undefined;
        const password = credentials?.password as string | undefined;
        if (!email || !password) return null;

        const user = db
          .select()
          .from(users)
          .where(eq(users.email, email.toLowerCase().trim()))
          .get();

        if (!user) return null;
        const valid = await compare(password, user.passwordHash);
        if (!valid) return null;

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          locale: user.locale,
          role: user.role || "user",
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
        if (user.name) token.name = user.name;
      }
      if (trigger === "update" && session) {
        if (session.name) token.name = session.name;
        if (session.locale) token.locale = session.locale;
      }
      // Keep role/name in sync with DB (hierarchy changes without re-login).
      if (token.id) {
        const row = db
          .select({
            role: users.role,
            name: users.name,
            locale: users.locale,
          })
          .from(users)
          .where(eq(users.id, String(token.id)))
          .get();
        if (row) {
          token.role = row.role || "user";
          token.name = row.name;
          token.locale = row.locale || "ru";
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.locale = (token.locale as string) ?? "ru";
        session.user.role = (token.role as string) ?? "user";
        if (token.name) session.user.name = token.name as string;
      }
      return session;
    },
  },
  secret: process.env.AUTH_SECRET,
});
