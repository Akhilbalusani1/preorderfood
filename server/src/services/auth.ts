import { createHash, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import type { LoginInput, Me, PasswordChangeInput, ProfileInput, RegisterInput } from '@pof/shared';
import { MongoServerError, ObjectId } from 'mongodb';
import type { Database, UserDoc } from '../db/collections.ts';
import { AppError, conflict } from '../errors.ts';

export const SESSION_DAYS = 14;
// Argon2id with OWASP's recommended minimum cost.
const HASH_OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password: string) => hash(password, HASH_OPTIONS);
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const isDuplicate = (error: unknown) => error instanceof MongoServerError && error.code === 11000;

export const toMe = (user: UserDoc): Me => ({
  id: user._id.toHexString(),
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: user.role,
});

export function createAuthService(database: Database) {
  const { users, sessions } = database;
  // Verified when the email is unknown so both failures take the same time.
  const decoy = hashPassword(randomBytes(16).toString('hex'));

  async function openSession(userId: ObjectId) {
    const token = randomBytes(32).toString('base64url');
    const createdAt = new Date();
    const expiresAt = new Date(createdAt.getTime() + SESSION_DAYS * 86_400_000);
    await sessions.insertOne({ _id: hashToken(token), userId, createdAt, expiresAt });
    return { token, expiresAt };
  }

  async function prepareUser(input: RegisterInput, role: UserDoc['role'], restaurantIds: ObjectId[]): Promise<UserDoc> {
    const now = new Date();
    return {
      _id: new ObjectId(),
      name: input.name,
      email: input.email,
      phone: input.phone,
      passwordHash: await hashPassword(input.password),
      role,
      restaurantIds,
      blocked: false,
      isSample: false,
      createdAt: now,
      updatedAt: now,
    };
  }
  const explainDuplicate = (error: unknown) =>
    isDuplicate(error)
      ? new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists. Sign in instead.', { email: 'Already registered' })
      : error;

  return {
    openSession,
    prepareUser,
    explainDuplicate,

    async register(input: RegisterInput) {
      const user = await prepareUser(input, 'customer', []);
      try {
        await users.insertOne(user);
      } catch (error) {
        throw explainDuplicate(error);
      }
      return { user, session: await openSession(user._id) };
    },

    async login(input: LoginInput) {
      const user = await users.findOne({ email: input.email });
      const matches = await verify(user?.passwordHash ?? (await decoy), input.password);
      if (!user || !matches) throw new AppError(401, 'INVALID_CREDENTIALS', 'That email and password do not match.');
      if (user.blocked) throw new AppError(403, 'BLOCKED', 'This account has been blocked. Contact PreOrderFood for help.');
      return { user, session: await openSession(user._id) };
    },

    async logout(token: string) {
      await sessions.deleteOne({ _id: hashToken(token) });
    },

    async userForToken(token: string): Promise<UserDoc | null> {
      // The TTL index deletes lazily, so expiry is checked here as well.
      const session = await sessions.findOne({ _id: hashToken(token), expiresAt: { $gt: new Date() } });
      return session ? users.findOne({ _id: session.userId, blocked: false }) : null;
    },

    async updateProfile(user: UserDoc, input: ProfileInput) {
      const updated = await users.findOneAndUpdate(
        { _id: user._id },
        { $set: { name: input.name, phone: input.phone, updatedAt: new Date() } },
        { returnDocument: 'after' },
      );
      if (!updated) throw conflict('CONFLICT', 'This account no longer exists.');
      return updated;
    },

    /** Ends every session, including any an attacker holds, then opens a new one. */
    async changePassword(user: UserDoc, input: PasswordChangeInput) {
      if (!(await verify(user.passwordHash, input.currentPassword))) {
        throw new AppError(422, 'VALIDATION_FAILED', 'Your current password is not right.', { currentPassword: 'This does not match' });
      }
      await users.updateOne({ _id: user._id }, { $set: { passwordHash: await hashPassword(input.newPassword), updatedAt: new Date() } });
      await sessions.deleteMany({ userId: user._id });
      return openSession(user._id);
    },
  };
}
export type AuthService = ReturnType<typeof createAuthService>;
