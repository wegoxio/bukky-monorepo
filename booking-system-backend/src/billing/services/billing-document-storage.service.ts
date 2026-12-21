import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class BillingDocumentStorageService {
  private readonly client: S3Client;
  private readonly bucket: string | undefined;

  constructor(private readonly config: ConfigService) {
    this.bucket = config.get<string>('BILLING_DOCUMENTS_S3_BUCKET');
    this.client = new S3Client({ region: config.get<string>('AWS_REGION') || 'us-east-1' });
  }

  isConfigured(): boolean {
    return Boolean(this.bucket);
  }

  async put(key: string, body: Buffer): Promise<void> {
    if (!this.bucket)
      throw new ServiceUnavailableException('El almacenamiento de facturas no está configurado.');
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: 'application/pdf',
        ContentDisposition: 'attachment',
        CacheControl: 'private, max-age=31536000, immutable',
        ServerSideEncryption: 'AES256',
        Metadata: { document: 'bukky-internal-invoice', immutable: 'true' },
      }),
    );
  }

  async get(key: string): Promise<Buffer> {
    if (!this.bucket)
      throw new ServiceUnavailableException('El almacenamiento de facturas no está configurado.');
    const result = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    if (!result.Body)
      throw new ServiceUnavailableException('El documento almacenado no está disponible.');
    return Buffer.from(await result.Body.transformToByteArray());
  }
}
