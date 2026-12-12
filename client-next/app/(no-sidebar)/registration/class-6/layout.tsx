import RegistrationClassGate from '../_shared/RegistrationClassGate';

export default function Layout({ children }: { children: React.ReactNode }) {
  return <RegistrationClassGate kind="class-6">{children}</RegistrationClassGate>;
}
