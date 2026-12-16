export default function BrandLogo({ size = 'md', className = '' }) {
  const dims =
    size === 'sm'
      ? 'w-7 h-7 rounded-lg'
      : size === 'xl'
      ? 'w-14 h-14 rounded-2xl'
      : size === 'lg'
      ? 'w-11 h-11 rounded-2xl'
      : 'w-9 h-9 rounded-xl';

  return (
    <div
      className={`inline-flex items-center justify-center bg-gradient-to-br from-indigo-600 via-violet-600 to-indigo-700 text-white shadow-sm shrink-0 ${dims} ${className}`}
      aria-label="HRAMS Logo"
    >
      <svg
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={
          size === 'sm'
            ? 'w-4 h-4'
            : size === 'xl'
            ? 'w-8 h-8'
            : size === 'lg'
            ? 'w-6 h-6'
            : 'w-5 h-5'
        }
      >
        {/* Stylized HRAMS geometric H + attendance check arc */}
        <path
          d="M7.5 8.5V23.5M16.5 8.5V16.5M7.5 16H16.5"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="22.5" cy="10.5" r="2.5" fill="currentColor" />
        <path
          d="M15.5 21.5L18.5 24.5L25.5 17.5"
          stroke="#A5F3FC"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
