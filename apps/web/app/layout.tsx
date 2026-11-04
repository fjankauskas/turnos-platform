import './globals.css';
export const metadata = { title: 'Turnos', description: 'Reservá tu turno online', manifest: '/manifest.webmanifest' };
export const viewport = { themeColor: '#111827' };
const themeScript = "try{var t=localStorage.getItem('theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}";
export default function Root({ children }: { children: React.ReactNode }) {
  return (<html lang="es" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
    <body className="bg-gray-50 dark:bg-gray-900">{children}
      <script dangerouslySetInnerHTML={{ __html: "if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js')" }} /></body></html>);
}
