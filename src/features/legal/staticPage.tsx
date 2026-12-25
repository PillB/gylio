import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { renderMarkdown } from './renderMarkdown';

export type StaticLegalSource = { es: string; en: string };

const TITLES = {
  privacy: 'Política de Privacidad / Privacy Policy',
  terms: 'Términos del Servicio / Terms of Service',
} as const;

/**
 * A script-free HTML copy of a legal document (Spanish, then English) for the
 * build output, so the text is readable and checkable without running the app.
 */
export function staticLegalPage(doc: keyof typeof TITLES, source: StaticLegalSource, base: string): string {
  const page = (
    <html lang="es-PE">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{TITLES[doc]}</title>
        <link rel="icon" href={`${base}favicon.svg`} />
      </head>
      <body>
        {/* The page is opened from sign-in and from the app's footer; installed, it has no address bar to leave by. */}
        <nav aria-label="Gylio">
          <p>
            <a href={base}>Volver a Gylio / Back to Gylio</a>
          </p>
          <p>
            <a href="#english" lang="en">
              Read in English
            </a>
          </p>
        </nav>
        <main>
          <section lang="es-PE">{renderMarkdown(source.es, base)}</section>
          <section lang="en" id="english">{renderMarkdown(source.en, base)}</section>
        </main>
      </body>
    </html>
  );
  return `<!doctype html>${renderToStaticMarkup(page)}\n`;
}
