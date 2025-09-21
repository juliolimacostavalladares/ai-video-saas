import AWS from 'aws-sdk';

const s3 = new AWS.S3({
  accessKeyId: 'jw2saty42gdg7576np7jsv5aw2fa',
  secretAccessKey: 'j3mezwkasj766hdtwb4lgxrmwfmrra5v24srzkmdekuak6oivps74',
  region: 'us-east-1',
  endpoint: 'https://gateway.storjshare.io',
  s3ForcePathStyle: true,
});

export async function uploadToS3(
  buffer: Buffer,
  key: string,
  contentType: string = 'application/octet-stream'
): Promise<string> {
  const bucketName = process.env.AWS_S3_BUCKET || 'ai-video-saas';
  
  const params = {
    Bucket: bucketName,
    Key: key,
    Body: buffer,
    ContentType: contentType,
    ACL: 'public-read' as const,
  };

  try {
    const result = await s3.upload(params).promise();
    return result.Location;
  } catch (error: any) {
    console.error('Erro no upload S3:', error);
    // Se o bucket não existir, tentar criar
    if (error.code === 'NoSuchBucket') {
      console.log('Bucket não existe, tentando criar...');
      await s3.createBucket({ Bucket: bucketName }).promise();
      const result = await s3.upload(params).promise();
      return result.Location;
    }
    throw error;
  }
}

export async function uploadFileToS3(
  filePath: string,
  key: string,
  contentType: string = 'application/octet-stream'
): Promise<string> {
  const fs = require('fs');
  const fileContent = fs.readFileSync(filePath);
  const bucketName = process.env.AWS_S3_BUCKET || 'ai-video-saas';
  
  const params = {
    Bucket: bucketName,
    Key: key,
    Body: fileContent,
    ContentType: contentType,
    ACL: 'public-read' as const,
  };

  try {
    const result = await s3.upload(params).promise();
    return result.Location;
  } catch (error: any) {
    console.error('Erro no upload S3:', error);
    // Se o bucket não existir, tentar criar
    if (error.code === 'NoSuchBucket') {
      console.log('Bucket não existe, tentando criar...');
      await s3.createBucket({ Bucket: bucketName }).promise();
      const result = await s3.upload(params).promise();
      return result.Location;
    }
    throw error;
  }
}

export async function deleteFromS3(key: string): Promise<void> {
  const bucketName = process.env.AWS_S3_BUCKET || 'ai-video-saas';
  const params = {
    Bucket: bucketName,
    Key: key,
  };

  await s3.deleteObject(params).promise();
}
