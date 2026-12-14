import { AuthPromo } from '@/features/auth/components/AuthPromo';
import { Logo } from '@/features/auth/components/Logo';

export default function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <main className="h-dvh w-full overflow-hidden bg-white">
      <div className="grid h-full grid-cols-1 lg:grid-cols-[55%_45%]">
        <AuthPromo />
        <section className="auth-right relative h-full min-h-0 px-5 py-4 sm:px-8 lg:px-10">
          <div className="absolute left-5 top-4 z-10 sm:left-8 lg:left-10">
            <Logo />
          </div>
          <div className="mx-auto flex min-h-full w-full max-w-[420px] items-center py-14 sm:py-16 lg:py-12">
            {children}
          </div>
        </section>
      </div>
    </main>
  );
}
