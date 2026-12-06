import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthUser } from '../common/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { BASE_CURRENCY, convertMinor } from './currency.rules';
import { CreateCurrencyDto, UpdateCurrencyDto } from './dto/currency.dto';

@Injectable()
export class CurrencyService {
  constructor(private prisma: PrismaService) {}

  /** Every currency the admin has set up, with its latest rate. The base currency always has rate 1. */
  async list() {
    const [currencies, rates] = await Promise.all([
      this.prisma.currency.findMany({ orderBy: { code: 'asc' } }),
      this.prisma.exchangeRate.findMany({ orderBy: { createdAt: 'desc' } }),
    ]);
    return currencies
      .map((c) => {
        const latest = rates.find((r) => r.currency === c.code);
        return { ...c, isBase: c.code === BASE_CURRENCY, rateToBase: c.code === BASE_CURRENCY ? 1 : latest ? Number(latest.rateToBase) : null, updatedAt: latest?.createdAt ?? null };
      })
      .sort((a, b) => Number(b.isBase) - Number(a.isBase) || a.code.localeCompare(b.code));
  }

  /** The currencies anyone can switch to, with the rate the browser converts prices with. */
  async active() {
    return (await this.list())
      .filter((c) => c.isActive && c.rateToBase !== null)
      .map((c) => ({ code: c.code, name: c.name, symbol: c.symbol, decimals: c.decimals, isBase: c.isBase, rateToBase: c.rateToBase as number }));
  }

  /** Latest rate of each currency to the base currency, as a plain lookup. */
  async rates(): Promise<Record<string, number>> {
    const out: Record<string, number> = { [BASE_CURRENCY]: 1 };
    for (const c of await this.list()) if (c.rateToBase !== null) out[c.code] = c.rateToBase;
    return out;
  }

  /** Turns an amount in one currency into another using the current rates. */
  async convert(amountMinor: number, from: string, to: string): Promise<number> {
    if (from === to) return amountMinor;
    return convertMinor(amountMinor, from, to, await this.rates());
  }

  async create(user: AuthUser, dto: CreateCurrencyDto) {
    if (await this.prisma.currency.findUnique({ where: { code: dto.code } })) throw new ConflictException(`${dto.code} is already in the list`);
    if (dto.code !== BASE_CURRENCY && !dto.rateToBase) throw new BadRequestException(`Give the exchange rate: how many ${BASE_CURRENCY} one ${dto.code} is worth`);
    await this.prisma.currency.create({ data: { code: dto.code, name: dto.name.trim(), symbol: dto.symbol.trim(), decimals: dto.decimals ?? 2 } });
    if (dto.rateToBase && dto.code !== BASE_CURRENCY) await this.prisma.exchangeRate.create({ data: { currency: dto.code, rateToBase: dto.rateToBase, note: 'First rate', createdById: user.id } });
    return this.list();
  }

  async update(code: string, dto: UpdateCurrencyDto) {
    code = code.toUpperCase();
    const c = await this.prisma.currency.findUnique({ where: { code } });
    if (!c) throw new NotFoundException('Unknown currency');
    if (code === BASE_CURRENCY && dto.isActive === false) throw new BadRequestException(`${BASE_CURRENCY} is the base currency and cannot be switched off`);
    await this.prisma.currency.update({ where: { code }, data: { ...(dto.name ? { name: dto.name.trim() } : {}), ...(dto.symbol ? { symbol: dto.symbol.trim() } : {}), ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}) } });
    return this.list();
  }

  async setRate(user: AuthUser, code: string, rateToBase: number, note?: string) {
    code = code.toUpperCase();
    if (!(await this.prisma.currency.findUnique({ where: { code } }))) throw new BadRequestException('Unknown currency');
    if (code === BASE_CURRENCY) throw new BadRequestException(`${BASE_CURRENCY} is the base currency and always has rate 1`);
    await this.prisma.exchangeRate.create({ data: { currency: code, rateToBase, note, createdById: user.id } });
    return this.list();
  }

  history(code: string) {
    return this.prisma.exchangeRate.findMany({ where: { currency: code.toUpperCase() }, orderBy: { createdAt: 'desc' }, take: 50 });
  }

  // ---------- each person's own default ----------

  /** The currency new orders start in for this person: their own choice, else their seller's, else the base currency. */
  async defaultFor(user: AuthUser): Promise<string> {
    const [u, s] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: user.id }, select: { defaultCurrency: true } }),
      user.sellerId ? this.prisma.seller.findUnique({ where: { id: user.sellerId }, select: { defaultCurrency: true } }) : null,
    ]);
    return u?.defaultCurrency ?? s?.defaultCurrency ?? BASE_CURRENCY;
  }

  /** Vendors set it for the whole store (everyone logged in to that store shares it); admin sets their own. */
  async setDefault(user: AuthUser, code: string) {
    if (!(await this.active()).some((c) => c.code === code)) throw new BadRequestException('That currency is not available. Ask an administrator to switch it on.');
    if (user.role === 'SELLER' && user.sellerId) await this.prisma.seller.update({ where: { id: user.sellerId }, data: { defaultCurrency: code } });
    else await this.prisma.user.update({ where: { id: user.id }, data: { defaultCurrency: code } });
    return { currency: await this.defaultFor(user) };
  }
}
