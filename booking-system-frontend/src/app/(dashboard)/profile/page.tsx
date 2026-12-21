'use client';

import PageHeader from '@/modules/ui/PageHeader';
import { UserRound } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

export default function ProfilePage() {
  const { user, isAuthenticated, logout, isLoading } = useAuth();

  if (isLoading) {
    return <p>Cargando...</p>;
  }

  if (!isAuthenticated) {
    return <p>No estás autenticado.</p>;
  }

  return (
    <main style={{ padding: 24 }}>
      <PageHeader icon={UserRound} title="Perfil" description="Los datos de tu cuenta." />

      <p>
        <strong>ID:</strong> {user?.id}
      </p>
      <p>
        <strong>Nombre:</strong> {user?.name}
      </p>
      <p>
        <strong>Email:</strong> {user?.email}
      </p>

      <button
        onClick={() => {
          void logout();
        }}
      >
        Cerrar sesión
      </button>
    </main>
  );
}
