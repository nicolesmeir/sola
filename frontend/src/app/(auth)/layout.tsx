import { Logo } from "@/components/brand/Logo";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="mx-auto flex min-h-svh w-full max-w-[1480px] flex-col px-[22px] py-7 md:px-[42px] md:py-[42px] lg:px-[68px] lg:py-12">
      <header>
        <Logo />
      </header>
      <main id="main" tabIndex={-1} className="outline-none flex flex-1 items-center justify-center py-12">{children}</main>
    </div>
  );
}
