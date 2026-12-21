import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { AuthUser } from '../common/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { CreateMemberDto, UpdateMemberDto } from './dto/team.dto';
import { ALL_SELLER_KEYS, SELLER_PERMISSIONS, SELLER_PRESETS, cleanSellerPermissions } from './seller-permissions';
import { MAX_TEAM, ownerOf } from './team.rules';

const SELECT = { id: true, email: true, name: true, isActive: true, createdAt: true, sellerPermissions: true } as const;
/** Someone who is not the owner starts with look-only access until the owner ticks more. */
const DEFAULT_KEYS = SELLER_PRESETS.find((p) => p.id === 'VIEW')!.keys;

/**
 * Extra logins for one seller's store. Everyone on the team works in the same store with the same access;
 * only the owner (who registered the store) can add people, switch them off or reset their password.
 */
@Injectable()
export class TeamService {
  constructor(private prisma: PrismaService) {}

  private async members(sellerId: string) {
    const users = await this.prisma.user.findMany({ where: { sellerId, role: 'SELLER' }, select: SELECT, orderBy: { createdAt: 'asc' } });
    const owner = ownerOf(users);
    return users.map((u) => ({ ...u, isOwner: u.id === owner?.id, sellerPermissions: u.id === owner?.id ? [...ALL_SELLER_KEYS] : u.sellerPermissions }));
  }

  /** Throws unless the caller is the owner of their own store. */
  private async asOwner(user: AuthUser) {
    if (!user.sellerId) throw new ForbiddenException('Only sellers have a team');
    const members = await this.members(user.sellerId);
    if (!members.find((m) => m.id === user.id)?.isOwner) throw new ForbiddenException('Only the store owner can manage the team');
    return members;
  }

  async list(user: AuthUser) {
    if (!user.sellerId) throw new ForbiddenException('Only sellers have a team');
    const members = await this.members(user.sellerId);
    return { canManage: !!members.find((m) => m.id === user.id)?.isOwner, max: MAX_TEAM, catalogue: SELLER_PERMISSIONS, presets: SELLER_PRESETS, members: members.map((m) => ({ ...m, isYou: m.id === user.id })) };
  }

  /** For administrators looking at a seller. */
  async forSeller(sellerId: string) {
    if (!(await this.prisma.seller.findUnique({ where: { id: sellerId }, select: { id: true } }))) throw new NotFoundException('Seller not found');
    const members = await this.members(sellerId);
    return { canManage: false, max: MAX_TEAM, catalogue: SELLER_PERMISSIONS, presets: SELLER_PRESETS, members: members.map((m) => ({ ...m, isYou: false })) };
  }

  async create(user: AuthUser, dto: CreateMemberDto) {
    const members = await this.asOwner(user);
    if (members.length >= MAX_TEAM) throw new BadRequestException(`A store can have at most ${MAX_TEAM} logins`);
    const email = dto.email.toLowerCase().trim();
    if (await this.prisma.user.findUnique({ where: { email } })) throw new ConflictException('This email is already used by another login');
    return this.prisma.user.create({
      data: { email, name: dto.name.trim(), passwordHash: await argon2.hash(dto.password), role: 'SELLER', sellerId: user.sellerId!, sellerPermissions: dto.permissions ? cleanSellerPermissions(dto.permissions) : DEFAULT_KEYS },
      select: SELECT,
    });
  }

  private async target(user: AuthUser, id: string) {
    const members = await this.asOwner(user);
    const m = members.find((x) => x.id === id);
    if (!m) throw new NotFoundException('Team member not found');
    return m;
  }

  async update(user: AuthUser, id: string, dto: UpdateMemberDto) {
    const m = await this.target(user, id);
    if (dto.isActive === false && m.isOwner) throw new BadRequestException('The store owner cannot be switched off');
    return this.prisma.user.update({ where: { id }, data: { ...(dto.name ? { name: dto.name.trim() } : {}), ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}), ...(dto.permissions && !m.isOwner ? { sellerPermissions: cleanSellerPermissions(dto.permissions) } : {}) }, select: SELECT });
  }

  async setPassword(user: AuthUser, id: string, password: string) {
    const m = await this.target(user, id);
    if (m.isOwner && m.id !== user.id) throw new BadRequestException('The owner changes their own password');
    await this.prisma.user.update({ where: { id }, data: { passwordHash: await argon2.hash(password) } });
    return { ok: true };
  }
}
