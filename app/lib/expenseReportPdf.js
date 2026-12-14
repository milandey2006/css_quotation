import { ENTRY_TYPES, monthTitle } from './ledger';

// Month-end credit / debit report: one person's passbook, or everybody's totals followed by each
// person's entries. jsPDF's built-in font has no rupee sign, so amounts are written "Rs.".
const rs = (n) => `${n < 0 ? '- ' : ''}Rs. ${Math.abs(n).toLocaleString('en-IN')}`;
const day = (iso) => iso.split('-').reverse().join('-');
const SUMS = ['opening', 'float', 'collected', 'spent', 'returned', 'closing'];

export function reportPages(report, key = null) {
  const people = key ? report.people.filter((p) => p.key === key) : report.people.filter((p) => p.entries.length || p.opening);
  const pages = [];
  if (!key) {
    pages.push({
      heading: 'All staff',
      head: ['Name', 'Opening', 'Given', 'From client', 'Spent', 'Returned', 'Closing'],
      body: people.map((p) => [p.name, ...SUMS.map((k) => rs(p[k]))]),
      foot: ['Total', ...SUMS.map((k) => rs(people.reduce((s, p) => s + p[k], 0)))],
      right: [1, 2, 3, 4, 5, 6],
    });
  }
  for (const p of people.filter((x) => key || x.entries.length)) {
    pages.push({
      heading: p.name,
      head: ['Date', 'Entry', 'Note', 'Credit (in)', 'Debit (out)', 'Balance'],
      body: [
        ['', 'Opening balance', '', '', '', rs(p.opening)],
        ...p.entries.map((e) => {
          const { label, side } = ENTRY_TYPES[e.type];
          return [
            day(e.date),
            [label, e.type === 'spent' ? e.category : e.clientName].filter(Boolean).join(': '),
            e.purpose || '',
            side === 'credit' ? rs(e.amount) : '',
            side === 'debit' ? rs(e.amount) : '',
            rs(e.balance),
          ];
        }),
      ],
      foot: ['', 'Closing balance', '', rs(p.float + p.collected), rs(p.spent + p.returned), rs(p.closing)],
      right: [3, 4, 5],
      dated: true,
    });
  }
  const title = `Expense Report - ${monthTitle(report.month)}`;
  const who = key ? ` - ${people[0]?.name || ''}` : '';
  return { title, pages, fileName: `${title}${who}.pdf`.replace(/[<>:"/\\|?*]+/g, '-') };
}

export async function buildExpenseReportPdf(report, key = null, logo = null) {
  const { jsPDF } = await import('jspdf');
  const { autoTable } = await import('jspdf-autotable');
  const { title, pages, fileName } = reportPages(report, key);
  const doc = new jsPDF();
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();

  pages.forEach((page, i) => {
    if (i) doc.addPage();
    // Same letterhead as the attendance report.
    if (logo?.dataUrl) doc.addImage(logo.dataUrl, 'PNG', 14, 12, logo.h ? (logo.w / logo.h) * 16 : 16, 16);
    doc.setFont(undefined, 'bold').setFontSize(16).setTextColor(30, 58, 138);
    doc.text('Champion Security System', 34, 18);
    doc.setFont(undefined, 'normal').setFontSize(8).setTextColor(60);
    doc.text('CCTV . Intruder Alarm . Access Controls . Multi Apt. VDP', 34, 23);
    doc.text('Office-21 A Gr Floor, New Apollo Estate, Old Nagardas Road, Andheri East, Mumbai 400069', 34, 27);
    doc.text('admin@championsecuritysystem.com', 34, 31);
    doc.setDrawColor(200).line(14, 35, width - 14, 35);

    doc.setFont(undefined, 'bold').setFontSize(13).setTextColor(0);
    doc.text(page.heading, 14, 43);
    doc.setFont(undefined, 'normal').setFontSize(9);
    doc.text(title, 14, 49);

    autoTable(doc, {
      startY: 54,
      margin: { bottom: 18 },
      head: [page.head],
      body: page.body,
      foot: [page.foot],
      showFoot: 'lastPage',
      styles: { fontSize: 8.5, cellPadding: 1.8, overflow: 'linebreak' },
      headStyles: { fillColor: [41, 128, 185], textColor: 255 },
      footStyles: { fillColor: [226, 232, 240], textColor: 20 },
      columnStyles: {
        ...Object.fromEntries(page.right.map((c) => [c, { halign: 'right' }])),
        ...(page.dated ? { 0: { cellWidth: 20 } } : {}),
      },
      didParseCell: (d) => {
        if (d.section !== 'body' && page.right.includes(d.column.index)) d.cell.styles.halign = 'right';
      },
    });
  });

  for (let p = 1; p <= doc.internal.getNumberOfPages(); p++) {
    doc.setPage(p);
    doc.setDrawColor(220).line(14, height - 14, width - 14, height - 14);
    doc.setFontSize(7.5).setTextColor(150);
    doc.text('This is a system-generated expense report.', 14, height - 9);
    doc.text('Champion Security System', width - 14, height - 9, { align: 'right' });
  }
  return { doc, fileName };
}
