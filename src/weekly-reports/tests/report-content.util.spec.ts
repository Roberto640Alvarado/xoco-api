import { describe, expect, it } from 'vitest';
import { ReportContentError, sanitizeReportContent } from '../utils/report-content.util.js';

const chart = {
  titulo: 'Venta diaria de Centrika',
  tipo: 'barras',
  etiquetas: ['Sáb', 'Dom'],
  series: [{ nombre: 'Venta', valores: [120.5, 98] }],
  formato: 'moneda',
};

const table = {
  titulo: 'Top productos',
  columnas: [{ titulo: 'Producto' }, { titulo: 'Unidades', formato: 'numero' }],
  filas: [['Bombones x6', 42]],
};

describe('sanitizeReportContent', () => {
  it('acepta texto con formato, listas y bloques de Xoco IA', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2, textAlign: null, id: 'x' }, content: [{ type: 'text', text: 'Resumen' }] },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Subió ', marks: [{ type: 'bold' }] },
            { type: 'text', text: 'ver', marks: [{ type: 'link', attrs: { href: 'https://xoco.com', target: '_blank', class: null } }] },
          ],
        },
        { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Reforzar degustaciones' }] }] }] },
        { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [{ type: 'paragraph' }] }] },
        { type: 'aiChart', attrs: { chart } },
        { type: 'aiTable', attrs: { table } },
      ],
    };
    const clean = sanitizeReportContent(doc);
    expect(clean.content[0]).toEqual({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Resumen' }] });
    expect(clean.content[1].content?.[1].marks).toEqual([{ type: 'link', attrs: { href: 'https://xoco.com' } }]);
    expect(clean.content[4].attrs?.chart).toMatchObject({ titulo: 'Venta diaria de Centrika' });
    expect(clean.content[5].attrs?.table).toMatchObject({ titulo: 'Top productos' });
  });

  it('quita enlaces peligrosos pero deja el texto', () => {
    const clean = sanitizeReportContent({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'clic', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }] }],
    });
    expect(clean.content[0].content?.[0]).toEqual({ type: 'text', text: 'clic' });
  });

  it('rechaza bloques que el informe no permite', () => {
    expect(() => sanitizeReportContent({ type: 'doc', content: [{ type: 'iframe', attrs: { src: 'https://x' } }] })).toThrow(ReportContentError);
    expect(() => sanitizeReportContent({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'script' }] }] }] })).toThrow(
      'El formato "script" no está permitido en el informe.',
    );
  });

  it('rechaza gráficas mal formadas y documentos sin forma de doc', () => {
    expect(() => sanitizeReportContent({ type: 'doc', content: [{ type: 'aiChart', attrs: { chart: { titulo: 'x' } } }] })).toThrow(/gráficas/);
    expect(() => sanitizeReportContent({ type: 'paragraph' })).toThrow(ReportContentError);
    expect(() => sanitizeReportContent('<p>hola</p>')).toThrow(ReportContentError);
  });

  it('pide nivel en los títulos', () => {
    expect(() => sanitizeReportContent({ type: 'doc', content: [{ type: 'heading', attrs: { level: 6 } }] })).toThrow(/Falta información/);
  });
});
