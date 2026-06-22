import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface PokPayAuthResponse {
  statusCode: number;
  data: {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    tokenType: string;
  };
}

interface PokPayOrderResponse {
  statusCode: number;
  data: {
    id: string;
    status: string;
    amount: number;
    currency: string;
    [key: string]: any;
  };
}

interface PokPayConfirmResponse {
  statusCode: number;
  data: {
    status: string;
    [key: string]: any;
  };
}

interface PokPay3dsResponse {
  statusCode: number;
  data?: {
    payerAuthentication?: unknown;
  };
}

@Injectable()
export class PokpayService {
  private readonly logger = new Logger(PokpayService.name);
  private baseUrl: string;
  private keyId: string;
  private keySecret: string;
  private merchantId: string;

  private cachedToken: { token: string; expiresAt: number } | null = null;

  constructor(private readonly configService: ConfigService) {
    const nodeEnv = this.configService.get<string>('nodeEnv', 'development');
    this.baseUrl = this.configService.get<string>('pokpay.baseUrl') || '';
    this.keyId = this.configService.get<string>('pokpay.keyId') || '';
    this.keySecret = this.configService.get<string>('pokpay.keySecret') || '';
    this.merchantId = this.configService.get<string>('pokpay.merchantId') || '';

    if (nodeEnv === 'production' && !this.baseUrl) {
      throw new Error('FATAL: pokpay.baseUrl must be set in production environment');
    }
    if (!this.baseUrl) {
      this.baseUrl = 'https://api-staging.pokpay.io';
      this.logger.warn('PokPay baseUrl not set, defaulting to staging environment');
    }
  }

  private async getAccessToken(): Promise<string> {
    if (this.cachedToken && Date.now() < this.cachedToken.expiresAt) {
      return this.cachedToken.token;
    }

    const res = await fetch(`${this.baseUrl}/auth/sdk/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        keyId: this.keyId,
        keySecret: this.keySecret,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      const text = await res.text();
      this.logger.error(`PokPay auth failed: ${res.status} ${text}`);
      throw new Error(`PokPay authentication failed: ${res.status}`);
    }

    const data = (await res.json()) as PokPayAuthResponse;
    this.cachedToken = {
      token: data.data.accessToken,
      expiresAt: Date.now() + (data.data.expiresIn * 1000) - 60000,
    };
    return data.data.accessToken;
  }

  async createOrder(amount: number, currency: string = 'ALL', description?: string): Promise<string> {
    const accessToken = await this.getAccessToken();

    const res = await fetch(`${this.baseUrl}/merchants/${this.merchantId}/sdk-orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        amount,
        currency,
        description: description || 'Kartela.al Subscription',
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      this.logger.error(`PokPay createOrder failed: ${res.status} ${text}`);
      throw new Error(`PokPay order creation failed: ${res.status}`);
    }

    const data = (await res.json()) as PokPayOrderResponse;
    this.logger.log(`Created PokPay order ${data.data.id} for ${amount} ${currency}`);
    return data.data.id;
  }

  async getOrder(orderId: string): Promise<PokPayOrderResponse['data']> {
    const accessToken = await this.getAccessToken();

    const res = await fetch(`${this.baseUrl}/sdk-orders/${orderId}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!res.ok) {
      const text = await res.text();
      this.logger.error(`PokPay getOrder failed: ${res.status} ${text}`);
      throw new Error(`PokPay get order failed: ${res.status}`);
    }

    const data = (await res.json()) as PokPayOrderResponse;
    return data.data;
  }

  async confirmOrder(orderId: string, cardId?: string): Promise<PokPayConfirmResponse['data']> {
    const accessToken = await this.getAccessToken();

    const body: any = {};
    if (cardId) {
      body.cardId = cardId;
    }

    const res = await fetch(`${this.baseUrl}/sdk-orders/${orderId}/confirm`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text();
      this.logger.error(`PokPay confirmOrder failed: ${res.status} ${text}`);
      throw new Error(`PokPay confirm order failed: ${res.status}`);
    }

    const data = (await res.json()) as PokPayConfirmResponse;
    this.logger.log(`Confirmed PokPay order ${orderId}: ${data.data.status}`);
    return data.data;
  }

  async confirmOrderAsGuest(orderId: string): Promise<PokPayConfirmResponse['data']> {
    const accessToken = await this.getAccessToken();

    const res = await fetch(`${this.baseUrl}/sdk-orders/${orderId}/guest-confirm`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!res.ok) {
      const text = await res.text();
      this.logger.error(`PokPay guest confirm failed: ${res.status} ${text}`);
      throw new Error(`PokPay guest confirm failed: ${res.status}`);
    }

    const data = (await res.json()) as PokPayConfirmResponse;
    this.logger.log(`Guest-confirmed PokPay order ${orderId}: ${data.data.status}`);
    return data.data;
  }

  async setupTokenized3ds(cardId: string, orderId: string): Promise<unknown> {
    const accessToken = await this.getAccessToken();

    const res = await fetch(`${this.baseUrl}/credit-debit-cards/${cardId}/setup-tokenized-3ds`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        sdkOrder: { id: orderId },
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      this.logger.error(`PokPay setupTokenized3ds failed: ${res.status} ${text}`);
      throw new Error(`PokPay 3DS setup failed: ${res.status}`);
    }

    const data = (await res.json()) as PokPay3dsResponse;
    return data.data?.payerAuthentication;
  }
}
