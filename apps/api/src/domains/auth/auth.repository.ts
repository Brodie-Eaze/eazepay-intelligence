import { createHmac, randomBytes } from 'node:crypto';
import type { OrgRole, PrismaClient, RefreshToken, User } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { getEnv } from '../../config/env.js';
import { getBootstrapOrgId } from '../../shared/tenant/bootstrap-org.js';

export interface MembershipRef {
  orgId: string;
  role: OrgRole;
}

export class AuthRepository {
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Hash a refresh token for at-rest storage.
   *
   * HMAC-SHA-256 keyed with `JWT_REFRESH_SECRET`, not bare SHA-256. The raw
   * token is 48 random bytes, so SHA-256 alone would already be cryptographically
   * sound (no length-extension exposure on a fixed-length input), but HMAC:
   *
   *   - removes the theoretical length-extension class entirely
   *   - couples the index to the deployment's secret (an attacker with
   *     read-only DB access cannot pre-compute hashes from raw tokens
   *     without also obtaining the env)
   *   - costs nothing — same primitive, one extra parameter
   *
   * Standard pattern at financial platforms; cheap correctness win.
   */
  static hashRefresh(raw: string): string {
    return createHmac('sha256', getEnv().JWT_REFRESH_SECRET).update(raw).digest('hex');
  }

  static newRawRefreshToken(): string {
    return randomBytes(48).toString('base64url');
  }

  async findUserByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findFirst({ where: { email, deletedAt: null } });
  }

  async findUserById(id: string): Promise<User | null> {
    return this.prisma.user.findFirst({ where: { id, deletedAt: null } });
  }

  async findOldestMembership(userId: string): Promise<MembershipRef | null> {
    const m = await this.prisma.membership.findFirst({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      select: { orgId: true, role: true },
    });
    return m;
  }

  /**
   * Resolve the org a refresh token should be bound to. Phase 1 transition
   * helper: prefers the user's oldest Membership (matches the active-org
   * resolution in `signAccess`), falls back to the bootstrap org. Once
   * every user is guaranteed to have a Membership this can drop the
   * bootstrap fallback.
   */
  async resolveOrgIdForUser(userId: string): Promise<string> {
    const m = await this.findOldestMembership(userId);
    if (m) return m.orgId;
    return getBootstrapOrgId(this.prisma);
  }

  async recordLogin(userId: string): Promise<void> {
    await this.prisma.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
  }

  async createRefreshToken(args: {
    orgId: string;
    userId: string;
    familyId: string;
    rawToken: string;
    expiresAt: Date;
  }): Promise<RefreshToken> {
    return this.prisma.refreshToken.create({
      data: {
        id: uuidv7(),
        orgId: args.orgId,
        userId: args.userId,
        familyId: args.familyId,
        tokenHash: AuthRepository.hashRefresh(args.rawToken),
        expiresAt: args.expiresAt,
      },
    });
  }

  async findRefreshTokenByRaw(raw: string): Promise<RefreshToken | null> {
    return this.prisma.refreshToken.findUnique({
      where: { tokenHash: AuthRepository.hashRefresh(raw) },
    });
  }

  async rotateRefreshToken(args: {
    oldId: string;
    newRaw: string;
    orgId: string;
    userId: string;
    familyId: string;
    expiresAt: Date;
  }): Promise<RefreshToken> {
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.refreshToken.create({
        data: {
          id: uuidv7(),
          orgId: args.orgId,
          userId: args.userId,
          familyId: args.familyId,
          tokenHash: AuthRepository.hashRefresh(args.newRaw),
          expiresAt: args.expiresAt,
        },
      });
      await tx.refreshToken.update({
        where: { id: args.oldId },
        data: { revokedAt: new Date(), replacedBy: created.id },
      });
      return created;
    });
  }

  async revokeFamily(familyId: string): Promise<number> {
    const res = await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return res.count;
  }

  async revokeAllForUser(userId: string): Promise<number> {
    const res = await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return res.count;
  }
}
