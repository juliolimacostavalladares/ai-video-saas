import { auth } from '@clerk/nextjs';
import { db } from './db';

export async function getCurrentUser() {
  const { userId } = auth();
  
  if (!userId) {
    return null;
  }

  // Buscar ou criar usuário no banco
  let user = await db.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    // Se o usuário não existe no banco, criar
    user = await db.user.create({
      data: {
        id: userId,
        email: '', // Será preenchido pelo webhook do Clerk
        name: '',
      },
    });
  }

  return user;
}

export function requireAuth() {
  try {
    const { userId } = auth();
    
    if (!userId) {
      throw new Error('Usuário não autenticado');
    }
    
    return userId;
  } catch (error) {
    // Re-lançar o erro para ser tratado pelas rotas de API
    throw new Error('Usuário não autenticado');
  }
}
