/**
 * Shared Layout Injector
 * Renders the unified Header (Custom SVG Brand Logo + "All Tools" dropdown + Privacy Popover) and Footer.
 */

const SUITE_NAME = 'QuickPrep Tools';

const BRAND_LOGO_SVG = `
  <svg class="brand-logo-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="qp-hdr-bg" x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#3B82F6"/>
        <stop offset="52%" stop-color="#2563EB"/>
        <stop offset="100%" stop-color="#06B6D4"/>
      </linearGradient>
      <linearGradient id="qp-hdr-bolt" x1="22" y1="16" x2="42" y2="48" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#FEF08A"/>
        <stop offset="100%" stop-color="#FACC15"/>
      </linearGradient>
    </defs>
    <rect width="64" height="64" rx="16" fill="url(#qp-hdr-bg)"/>
    <rect x="2" y="2" width="60" height="60" rx="14" stroke="#FFFFFF" stroke-opacity="0.22" stroke-width="1.5"/>
    <path d="M14 23V16C14 14.895 14.895 14 16 14H23" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M41 14H48C49.105 14 50 14.895 50 16V23" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M50 41V48C50 49.105 49.105 50 48 50H41" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M23 50H16C14.895 50 14 49.105 14 48V41" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M35.5 17L21.5 34H31.5L28.5 47L42.5 30H32.5L35.5 17Z" fill="url(#qp-hdr-bolt)" stroke="#FFFFFF" stroke-width="1.2" stroke-linejoin="round"/>
  </svg>
`;

const TOOLS = [
  {
    id: 'photo-size-prepper',
    name: 'Photo Size Prepper',
    path: 'tools/photo-size-prepper/index.html',
    active: true,
  },
  {
    id: 'id-card-combiner',
    name: 'Front & Back ID Card Combiner',
    path: 'tools/id-card-combiner/index.html',
    active: true,
  },
  {
    id: 'signature-cleaner',
    name: 'Paper Signature Cleaner',
    path: 'tools/signature-cleaner/index.html',
    active: true,
  },
  {
    id: 'passport-photo-maker',
    name: 'Passport Photo Maker',
    path: 'tools/passport-photo-maker/index.html',
    active: true,
  },
    {
    id: 'photo-signature-combiner',
    name: 'Photo + Signature Combiner',
    path: 'tools/photo-signature-combiner/index.html',
    active: true,
  },
  {
    id: 'photo-to-text',
    name: 'Photo-to-Text (OCR)',
    path: '#',
    active: false,
  },
];

export function initLayout({ activeTool = 'home', basePath = './', onBrandClick = null } = {}) {
  // Automatically attach favicon across every page
  if (!document.querySelector('link[rel="icon"]')) {
    const iconLink = document.createElement('link');
    iconLink.rel = 'icon';
    iconLink.type = 'image/svg+xml';
    iconLink.href = `${basePath}assets/favicon.svg`;
    document.head.appendChild(iconLink);
  }

  const headerMount = document.getElementById('site-header');
  const footerMount = document.getElementById('site-footer');

  if (headerMount) {
    const toolItemsHtml = TOOLS.map((tool) => {
      if (!tool.active) {
        return `
          <div class="dropdown-item is-disabled" aria-disabled="true">
            <span>${tool.name}</span>
            <span class="badge-soon">Soon</span>
          </div>`;
      }
      const isCurrent = tool.id === activeTool ? 'is-active' : '';
      return `
        <a class="dropdown-item ${isCurrent}" href="${basePath}${tool.path}">
          <span>${tool.name}</span>
        </a>`;
    }).join('');

    headerMount.className = 'site-header';
    headerMount.innerHTML = `
      <div class="container header-inner">
        <a class="brand-link" id="global-brand-link" href="${basePath}index.html" aria-label="${SUITE_NAME} Home">
          ${BRAND_LOGO_SVG}
          <span class="brand-wordmark">
            <span>Quick<span class="brand-wordmark-accent">Prep</span></span>
            <span class="brand-wordmark-sub">Tools</span>
          </span>
        </a>

        <div class="header-actions">
          <div class="tools-dropdown">
            <button
              type="button"
              class="dropdown-trigger"
              id="all-tools-btn"
              aria-expanded="false"
              aria-haspopup="true"
            >
              <span>All Tools</span>
              <span aria-hidden="true">▾</span>
            </button>
            <div class="dropdown-menu hidden" id="all-tools-menu" role="menu">
              ${toolItemsHtml}
            </div>
          </div>

          <div class="privacy-wrapper">
            <button
              type="button"
              class="privacy-pill"
              id="privacy-pill-btn"
              aria-expanded="false"
              aria-haspopup="true"
            >
              <span aria-hidden="true">🔒</span>
              <span>100% Private<span class="pill-text-long"> · Runs in Browser</span></span>
            </button>
            <div class="privacy-popover hidden" id="privacy-popover" role="tooltip">
              <strong>100% On-Device Processing</strong><br />
              Your photos never leave your phone or computer. All cropping, resizing, and
              compression happens locally inside your web browser—nothing is sent to any server.
            </div>
          </div>
        </div>
      </div>
    `;

    const toolsBtn = document.getElementById('all-tools-btn');
    const toolsMenu = document.getElementById('all-tools-menu');
    const privBtn = document.getElementById('privacy-pill-btn');
    const privPop = document.getElementById('privacy-popover');

    const closeAllMenus = () => {
      toolsMenu.classList.add('hidden');
      toolsBtn.setAttribute('aria-expanded', 'false');
      privPop.classList.add('hidden');
      privBtn.setAttribute('aria-expanded', 'false');
    };

    toolsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = toolsMenu.classList.contains('hidden');
      closeAllMenus();
      if (willOpen) {
        toolsMenu.classList.remove('hidden');
        toolsBtn.setAttribute('aria-expanded', 'true');
      }
    });

    privBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = privPop.classList.contains('hidden');
      closeAllMenus();
      if (willOpen) {
        privPop.classList.remove('hidden');
        privBtn.setAttribute('aria-expanded', 'true');
      }
    });

    privPop.addEventListener('click', (e) => e.stopPropagation());
    document.addEventListener('click', closeAllMenus);

    if (typeof onBrandClick === 'function') {
      document.getElementById('global-brand-link').addEventListener('click', (e) => {
        if (onBrandClick(e) === false) {
          e.preventDefault();
        }
      });
    }
  }

  if (footerMount) {
    footerMount.className = 'site-footer';
    footerMount.innerHTML = `
      <div class="container footer-inner">
        <div>
          <strong>${SUITE_NAME}</strong> · Your files never leave your device · Zero Login · No Watermarks
        </div>
        <nav class="footer-links" aria-label="Footer navigation">
          <a href="${basePath}tools/photo-size-prepper/index.html#faq-section">FAQ</a>
          <a href="${basePath}pages/about.html">About</a>
          <a href="${basePath}pages/privacy.html">Privacy Policy</a>
          <a href="${basePath}pages/terms.html">Terms</a>
          <a href="${basePath}pages/contact.html">Contact</a>
        </nav>
      </div>
    `;
  }
}
