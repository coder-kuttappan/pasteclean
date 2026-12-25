// Made-up test cases for every source and destination. All names, addresses and
// text are invented; the HTML copies the structure each app puts on the
// clipboard. Found by the stress test (tools/stress/README.md).
//
// expect:
//   inOrder        phrases that must all appear, in this order, in every destination
//   absent         strings that must not appear in any destination's visible text
//   separateLines  pairs that must stay on different lines
//   sameLine       pairs that must end up on one line (wrapped prose)
//   depth          minimum list nesting depth (not WhatsApp, which flattens)
//   cells          minimum table cells (not WhatsApp)
//   quote          the quote must survive
//   links          link addresses that must survive (as links, or written out in text)
//   mode           the source auto-detect should pick
// todo: why the case still fails; remove it with the fix.

const mso = b => `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><style>p.MsoNormal{margin:0}</style></head><body lang=EN-US><div class=WordSection1>${b}</div></body></html>`;
const P = t => `<p class=MsoNormal>${t}<o:p></o:p></p>`;
const msoLi = (lvl, n, t, num = false) => `<p class=MsoListParagraph style='margin-left:${36 * lvl}pt;text-indent:-18pt;mso-list:l0 level${lvl} lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>${num ? n + '.' : '·'}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;</span></span></span><![endif]>${t}<o:p></o:p></p>`;
const header = (from, to, subj) => `<div style='border:none;border-top:solid #E1E1E1 1.0pt;padding:3.0pt 0cm 0cm 0cm'><p class=MsoNormal><b>From:</b> ${from}<br><b>Sent:</b> Monday, 14 December 2026 10:02<br><b>To:</b> ${to}<br><b>Subject:</b> ${subj}</p></div>`;
const owa = b => `<div class="elementToProof" style="font-family:Aptos,Calibri,Helvetica,sans-serif;font-size:12pt;color:rgb(0,0,0)">${b}</div>`;
const quoted = (who, b) => `<div class="gmail_quote"><div dir="ltr" class="gmail_attr">On Mon, 14 Dec 2026 at 10:00, ${who} &lt;${who.split(' ')[0].toLowerCase()}@example.com&gt; wrote:<br></div><blockquote class="gmail_quote" style="margin:0px 0px 0px 0.8ex;border-left:1px solid rgb(204,204,204);padding-left:1ex">${b}</blockquote></div>`;

let thread = '';
for (let k = 1; k <= 24; k++) thread = `<div dir="ltr">Reply ${k}: point number ${k} about the rollout.</div>` + (thread ? quoted(`Person${k} Example`, thread) : '');

export const CASES = [
    // ---- Classic Outlook ----
    { name: 'Outlook nested bullets', html: mso(P('Hi Meera,') + P('Plan for the launch:') + msoLi(1, 1, 'Venue') + msoLi(2, 1, 'Book the hall in Indiranagar') + msoLi(3, 1, 'Confirm the projector') + msoLi(2, 2, 'Arrange parking') + msoLi(1, 2, 'Catering') + P('Thanks,') + P('Kiran')),
        expect: { inOrder: ['Plan for the launch', 'Venue', 'Book the hall in Indiranagar', 'Confirm the projector', 'Arrange parking', 'Catering', 'Kiran'], absent: ['·'], depth: 3, mode: 'outlook' } },
    { name: 'Outlook numbered list split by a paragraph', html: mso(P('Steps:') + msoLi(1, 1, 'Open the portal', true) + msoLi(1, 2, 'Download the form', true) + P('Note: the form changed last week.') + msoLi(1, 3, 'Sign and upload it', true) + msoLi(1, 4, 'Email the receipt', true)),
        expect: { inOrder: ['Open the portal', 'Download the form', 'Note: the form changed last week.', 'Sign and upload it', 'Email the receipt'], absent: ['1.Open', '3.Sign'], mode: 'outlook' } },
    { name: 'Outlook list paragraphs whose first word ends in a full stop', html: mso(P('Replies from the team:') + `<p class=MsoListParagraph>Yes. We agree with this.<o:p></o:p></p><p class=MsoListParagraph>Dr. Rao will attend.<o:p></o:p></p><p class=MsoListParagraph>2. The second point stays numbered.<o:p></o:p></p>`),
        expect: { inOrder: ['Yes. We agree with this.', 'Dr. Rao will attend.', 'The second point stays numbered.'], absent: ['2. 2.'] } },
    { name: 'Outlook mixed list levels', html: mso(msoLi(1, 1, 'Phase one', true) + msoLi(2, 1, 'Collect data') + msoLi(2, 2, 'Clean data') + msoLi(1, 2, 'Phase two', true) + msoLi(2, 1, 'Model')),
        expect: { inOrder: ['Phase one', 'Collect data', 'Clean data', 'Phase two', 'Model'], depth: 2 } },
    { name: 'Outlook inline replies in colour', html: mso(P('Answers inline in red below.') + P('Regards, Anil') + header('Divya Rao', 'Anil Kumar', 'Budget questions') + P('Anil, three questions:') +
        P('1. Can we move the review to Friday? <span style="color:red">ANIL: Yes, Friday 3pm works.</span>') + P('2. Is the travel budget approved? <span style="color:#C00000">ANIL: Not yet, waiting for finance.</span>') + P('Divya')),
        expect: { inOrder: ['Answers inline', 'Budget questions', 'move the review to Friday', 'Yes, Friday 3pm works', 'travel budget approved', 'waiting for finance'], mode: 'outlook' } },
    { name: 'Outlook reply quoted by a left border', html: mso(P('Sounds good, go ahead.') + `<div style='border:none;border-left:solid #1F497D 1.5pt;padding:0cm 0cm 0cm 4.0pt'>` + header('Ravi', 'Asha', 'Go ahead?') + P('Shall I send the invoice today?') + `</div>`),
        expect: { inOrder: ['Sounds good', 'Shall I send the invoice today?'], quote: true } },
    { name: 'Outlook thread three replies deep', html: mso(P('Agreed with Lata.') + header('Lata', 'Team', 'Re: Offsite') + P('Let us do Coorg.') + header('Ajay', 'Team', 'Re: Offsite') + P('Coorg or Wayanad?') + header('Mini', 'Team', 'Offsite') + P('Where should the offsite be?')),
        expect: { inOrder: ['Agreed with Lata.', 'Let us do Coorg.', 'Coorg or Wayanad?', 'Where should the offsite be?'], separateLines: [['From:', 'Sent:']] } },
    { name: 'Outlook table with merged cells', html: mso(P('Schedule:') + `<table class=MsoTableGrid border=1 cellspacing=0 cellpadding=0 style='border-collapse:collapse'><tr><td colspan=2>${P('Week 1')}</td><td>${P('Owner')}</td></tr><tr><td rowspan=2>${P('Design')}</td><td>${P('Wireframes')}</td><td>${P('Lata')}</td></tr><tr><td>${P('Review')}</td><td>${P('Joseph')}</td></tr></table>` + P('Thanks')),
        expect: { inOrder: ['Schedule', 'Week 1', 'Owner', 'Design', 'Wireframes', 'Lata', 'Review', 'Joseph', 'Thanks'], cells: 6 } },
    { name: 'Outlook two-column table', html: mso(P('Details:') + `<table class=MsoNormalTable border=1 cellspacing=0 cellpadding=0><tr><td>${P('Name')}</td><td>${P('Priya Nair')}</td></tr><tr><td>${P('Phone')}</td><td>${P('+91 98450 00000')}</td></tr><tr><td>${P('City')}</td><td>${P('Kochi')}</td></tr></table>`),
        expect: { inOrder: ['Name', 'Priya Nair', 'Phone', 'City', 'Kochi'], cells: 6 } },
    { name: 'Outlook bordered table with one long cell', html: mso(P('Status:') + `<table class=MsoTableGrid border=1 cellspacing=0 cellpadding=0><tr><td>${P('Item')}</td><td>${P('Owner')}</td><td>${P('Notes')}</td></tr><tr><td>${P('Chairs')}</td><td>${P('Lata')}</td><td>${P('The vendor confirmed the delivery window and asked us to keep the loading bay clear for the whole afternoon. The vendor confirmed the delivery window and asked us to keep the loading bay clear for the whole afternoon. The vendor confirmed the delivery window and asked us to keep the loading bay clear for the whole afternoon. The vendor confirmed the delivery window and asked us to keep the loading bay clear for the whole afternoon. The vendor confirmed the delivery window and asked us to keep the loading bay clear for the whole afternoon.')}</td></tr><tr><td>${P('Tables')}</td><td>${P('Joseph')}</td><td>${P('Done')}</td></tr></table>` + P('Thanks')),
        expect: { inOrder: ['Status:', 'Item', 'Owner', 'Notes', 'Chairs', 'Lata', 'delivery window', 'Tables', 'Joseph', 'Done', 'Thanks'], cells: 9, absent: ['<table', '<td'] } },
    { name: 'Table with a caption', html: '<div dir="ltr"><p>Results below.</p><table border="1"><caption>Quarterly sales</caption><tbody><tr><td>Region</td><td>Q1</td><td>Q2</td></tr><tr><td>South</td><td>1,200</td><td>1,450</td></tr><tr><td>North | East</td><td>900</td><td>1,010</td></tr></tbody></table></div>',
        expect: { inOrder: ['Results below.', 'Quarterly sales', 'Region', 'Q1', 'Q2', 'South', '1,450', 'North | East', '1,010'], cells: 9, column: ['1,010', 2], absent: ['<table', '<caption', '<tr', '\\|'], skip: ['markdown'] } },
    { name: 'Outlook signature lines', html: mso(P('See attached.') + P('Best regards,') + `<p class=MsoNormal><b>Farhan Sheikh</b><br>Senior Analyst | Example Analytics<br>Mob: +91 90000 11111<br><a href="https://example.com">example.com</a></p>`),
        expect: { inOrder: ['See attached', 'Farhan Sheikh', 'Senior Analyst', 'Mob', 'example.com'], separateLines: [['Farhan Sheikh', 'Senior Analyst'], ['Example Analytics', 'Mob']] } },
    { name: 'Outlook space after a bold label', html: mso(`<p class=MsoNormal><b>Name:</b><span style="mso-spacerun:yes">&nbsp;</span>Asha<o:p></o:p></p>`),
        expect: { inOrder: ['Name:', 'Asha'], absent: ['Name:Asha', ':**Asha', ':*Asha'] } },
    { name: 'Outlook email with the Excel namespace', html: `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><body><div class=WordSection1>${P('Please update the phones.')}<p class=MsoNormal><b>Marcin Example</b><br>IT Specialist<br>Tel. +48 22 000 00 00<o:p></o:p></p></div></body></html>`,
        expect: { inOrder: ['Please update the phones.', 'Marcin Example', 'IT Specialist'], separateLines: [['Marcin Example', 'IT Specialist']], mode: 'outlook' } },
    { name: 'Outlook right-to-left text', html: mso(P('Translation below:') + `<p class=MsoNormal dir=RTL style='text-align:right;direction:rtl'><span lang=AR-SA>مرحبا، الاجتماع غدا في الساعة العاشرة.</span></p><p class=MsoNormal dir=RTL style='text-align:right;direction:rtl'><span lang=HE>שלום, הפגישה מחר בעשר.</span></p>` + P('Thanks')),
        expect: { inOrder: ['Translation below', 'مرحبا، الاجتماع غدا في الساعة العاشرة.', 'שלום, הפגישה מחר בעשר.', 'Thanks'] } },
    { name: 'Outlook code with syntax colours in a pre block', html: mso(P('Try this:') + '<pre><code>Traceback (most recent </code><span style="color:#0000FF">call</span><code> last):</code>\n<code>  File "report.py", line 3</code></pre>' + P('Thanks')),
        expect: { inOrder: ['Try this:', 'Traceback (most recent call last):', 'File "report.py", line 3', 'Thanks'] } },

    // ---- Outlook on the web and new Outlook ----
    { name: 'Outlook on the web reply with a nested list', html: owa('Hi Tom,') + owa('Confirmed for <b>Thursday</b>. Agenda:') + `<ul style="margin-top:0;margin-bottom:0"><li><div role="presentation" class="elementToProof">Budget</div></li><li><div role="presentation" class="elementToProof">Hiring<ul><li><div class="elementToProof">Two engineers</div></li></ul></div></li></ul>` + owa('Neha') +
        `<div id="appendonsend"></div><hr style="display:inline-block;width:98%" tabindex="-1"><div id="divRplyFwdMsg" dir="ltr"><font face="Calibri, sans-serif" style="font-size:11pt" color="#000000"><b>From:</b> Tom Varghese<br><b>Sent:</b> 14 December 2026 09:10<br><b>To:</b> Neha Gupta<br><b>Subject:</b> Meeting</font><div>&nbsp;</div></div><div><div class="x_elementToProof">Are we still on for Thursday?</div></div>`,
        expect: { inOrder: ['Hi Tom', 'Confirmed for', 'Budget', 'Hiring', 'Two engineers', 'Neha', 'Tom Varghese', 'Are we still on for Thursday?'], depth: 2 } },
    { name: 'New Outlook nested numbered list', html: owa('Order of the day:') + `<ol style="list-style-type:decimal"><li><div class="elementToProof">Welcome</div></li><li><div class="elementToProof">Results</div><ol style="list-style-type:lower-alpha"><li><div class="elementToProof">Q3 numbers</div></li><li><div class="elementToProof">Q4 forecast</div></li></ol></li><li><div class="elementToProof">Questions</div></li></ol>`,
        expect: { inOrder: ['Order of the day', 'Welcome', 'Results', 'Q3 numbers', 'Q4 forecast', 'Questions'], depth: 2 } },

    // ---- Gmail ----
    { name: 'Gmail nested replies', html: `<div dir="ltr">Final answer: yes.<div><br></div>${quoted('Sunil Menon', `<div dir="ltr">Can you confirm?</div>${quoted('Rekha Iyer', '<div dir="ltr">Please check the numbers.</div>')}`)}</div>`,
        expect: { inOrder: ['Final answer: yes.', 'Sunil Menon', 'Can you confirm?', 'Rekha Iyer', 'Please check the numbers.'], quote: true, mode: 'gmail' } },
    { name: 'Gmail thread of 25 replies', html: `<div dir="ltr"><div dir="ltr">Reply 25: closing this out.</div>${quoted('Person25 Example', thread)}</div>`,
        expect: { inOrder: ['Reply 25', 'Reply 24', 'Reply 13', 'Reply 2', 'Reply 1'], quote: true } },
    { name: 'Gmail lists, link and image', html: `<div dir="ltr"><div>Links for the trip:</div><ol><li><a href="https://example.com/train">Train booking</a></li><li>Hotel<ul><li>Check-in 2pm</li><li>Breakfast included</li></ul></li></ol><div>Photo:</div><div><img src="https://example.com/p.jpg" alt="beach.jpg" width="400" height="300"></div></div>`,
        expect: { inOrder: ['Links for the trip', 'Train booking', 'Hotel', 'Check-in 2pm', 'Breakfast included'], depth: 2, absent: ['!beach'] } },
    { name: 'Gmail signature block holding body text', html: '<div dir="ltr"><div>Hi team,</div><div>Thanks for the notes from Monday. I went through all of them and agree with most of the plan.</div><div><div class="gmail_signature" data-smartmail="gmail_signature"><div>One change: please move the launch to the second week of April.</div><div>Asha</div></div></div></div>',
        expect: { inOrder: ['Hi team,', 'agree with most of the plan', 'please move the launch to the second week of April'] } },
    { name: 'Gmail signature kept unless removal is asked for', html: '<div dir="ltr"><div>Hi team,</div><div>The draft is attached.</div><div><br></div>-- <br><div dir="ltr" class="gmail_signature" data-smartmail="gmail_signature"><div>Arjun Pillai<br>Trivandrum</div></div></div>',
        expect: { inOrder: ['Hi team,', 'The draft is attached.', 'Arjun Pillai', 'Trivandrum'] } },
    { name: 'Gmail message copied with its sender line', html: '<div style="font:0.875rem Arial"><div>Dear Ravi,</div><table><tbody><tr><td><span data-hovercard-id="asha@example.com">Asha Test</span></td><td>Thu 10 Dec</td></tr><tr><td>to ravi</td><td></td></tr></tbody></table><div>Please <b>confirm</b> the date.</div></div>',
        expect: { inOrder: ['Dear Ravi,', 'Asha Test', 'Thu 10 Dec', 'to ravi', 'the date.'], absent: ['TestThu', 'Decto'], separateLines: [['Thu 10 Dec', 'to ravi']] } },
    { name: 'Gmail conversation view header with a name heading', html: '<div style="font-size: 0.875rem;"><div>Please share the invoice number.</div><table cellpadding="0"><tbody><tr><td><h3><span email="asha@example.com">Asha Test</span></h3></td><td>Thu 10 Dec, 15:55</td><td></td><td></td></tr><tr><td colspan="3"><table><tbody><tr><td>to ravi, meera</td></tr></tbody></table></td><td></td></tr></tbody></table><div>Hello,</div><div>Regards,<br>Asha</div></div>',
        expect: { inOrder: ['invoice number', 'Asha Test', 'Thu 10 Dec, 15:55', 'to ravi, meera', 'Hello,'], absent: ['15:55to'], separateLines: [['15:55', 'to ravi']] } },
    { name: 'Layout table with one short line per row', html: '<div dir="ltr"><div>Booking details:</div><table><tbody><tr><td>Hotel Sea View</td></tr><tr><td>Check-in 2pm</td></tr></tbody></table><div>See you there.</div></div>',
        expect: { inOrder: ['Booking details:', 'Hotel Sea View', 'Check-in 2pm', 'See you there.'], absent: ['ViewCheck'], separateLines: [['Hotel Sea View', 'Check-in 2pm']] } },
    { name: 'Text in angle brackets', html: '<div dir="ltr">Replace &lt;your name&gt; with your name. Use List&lt;String&gt; and send the &lt;draft&gt; by Friday.</div>',
        expect: { inOrder: ['Replace <your name> with your name.', 'List<String>', 'send the <draft> by Friday'] } },
    { name: 'Markdown table with <br> line breaks, as AI chat tools write it', plain: '## Plan\n\n**Note:** two steps.\n\n| Step | Notes |\n| --- | --- |\n| 1 | First line<br>Second line |\n| 2 | Third line<br/>Fourth line<br />Fifth line |\n\nUse <b>bold</b> sparingly.',
        expect: { inOrder: ['Plan', 'First line', 'Second line', 'Third line', 'Fourth line', 'Fifth line', 'Use <b>bold</b> sparingly.'], absent: ['<br'], separateLines: [['First line', 'Second line'], ['Fourth line', 'Fifth line']], cells: 6, skip: ['markdown', 'whatsapp'] } },
    { name: 'Characters Markdown would escape', html: '<div dir="ltr">Price is $5 * 3 = $15 and file_name_v2.txt, 2*3*4 and # not a heading.<div>1990. A great year.</div><div>- not a list, just a dash</div><div>[draft] item #1</div></div>',
        expect: { inOrder: ['$5 * 3 = $15', 'file_name_v2.txt', '2*3*4', '# not a heading', '1990. A great year', '- not a list', '[draft] item #1'], skip: ['markdown'] } },
    { name: 'Malayalam with joiners', html: '<div dir="ltr">പ്രിയ സുഹൃത്തേ,<div>നാളെ രാവിലെ യോഗം ഉണ്ട്. എന്‍റെ വീട്ടിൽ വരൂ. അവന്‍ വരും.</div><div>നന്ദി</div></div>',
        expect: { inOrder: ['പ്രിയ സുഹൃത്തേ', 'എന്‍റെ', 'അവന്‍ വരും', 'നന്ദി'] } },
    { name: 'Hindi, Tamil, Bengali, Kannada and Telugu', html: '<div dir="ltr">नमस्ते रमेश जी,<div>कल की बैठक क्ष्‍ के साथ।</div><div>வணக்கம், நாளை சந்திப்போம்.</div><div>ধন্যবাদ। ಧನ್ಯವಾದಗಳು. ధన్యవాదాలు.</div></div>',
        expect: { inOrder: ['नमस्ते रमेश जी', 'क्ष्‍', 'வணக்கம்', 'ধন্যবাদ', 'ಧನ್ಯವಾದಗಳು', 'ధన్యవాదాలు'] } },
    { name: 'Persian with non-joiners', html: '<div dir="rtl">من می‌خواهم فردا به خانه‌ی شما بیایم.</div>',
        expect: { inOrder: ['می‌خواهم', 'خانه‌ی'] } },
    { name: 'Joined emoji', html: '<div dir="ltr">Great work team 👏🏽🎉<div>Family trip: 👨‍👩‍👧‍👦, 👩‍💻 and 🏳️‍🌈 flags, 🇮🇳 too.</div></div>',
        expect: { inOrder: ['👏🏽🎉', '👨‍👩‍👧‍👦', '👩‍💻', '🏳️‍🌈', '🇮🇳'] } },

    // ---- Word, Excel, Google Docs ----
    { name: 'Word headings, nested list and table', html: `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta name=ProgId content=Word.Document></head><body><h1 class=MsoHeading1>Quarterly Plan</h1>${P('Intro paragraph about goals.')}<h2 class=MsoHeading2>Risks</h2>${msoLi(1, 1, 'Supply delays')}${msoLi(2, 1, 'Port strike')}${msoLi(1, 2, 'Hiring')}<table class=MsoTableGrid border=1><tr><td>${P('Item')}</td><td>${P('Cost')}</td></tr><tr><td>${P('Laptops')}</td><td>${P('₹4,20,000')}</td></tr></table></body></html>`,
        expect: { inOrder: ['Quarterly Plan', 'Intro paragraph', 'Risks', 'Supply delays', 'Port strike', 'Hiring', 'Item', 'Cost', 'Laptops', '₹4,20,000'], absent: ['·'], depth: 2, cells: 4, mode: 'word' } },
    { name: 'Excel cell spanning two columns', html: `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><body><table><tr><td>Region</td><td>Q1</td><td>Q2</td></tr><tr><td>South</td><td>1,200</td><td>1,450</td></tr><tr><td colspan=2>Total</td><td>2,650</td></tr></table></body></html>`,
        plain: 'Region\tQ1\tQ2\nSouth\t1,200\t1,450\nTotal\t\t2,650',
        expect: { inOrder: ['Region', 'Q1', 'Q2', 'South', '1,200', '1,450', 'Total', '2,650'], cells: 9, column: ['2,650', 2], mode: 'excel' } },
    { name: 'Excel cell spanning two rows', html: `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><body><table><tr><td>Region</td><td>Jan</td><td>Feb</td></tr><tr><td rowspan=2>North</td><td>5</td><td>6</td></tr><tr><td>9</td><td>10</td></tr></table></body></html>`,
        plain: 'Region\tJan\tFeb\nNorth\t5\t6\n\t9\t10',
        expect: { inOrder: ['Region', 'Jan', 'Feb', 'North', '5', '6', '9', '10'], column: ['10', 2], mode: 'excel' } },
    { name: 'Google Docs headings, nested list and table', html: `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1a2b3c4d-7fff-1234"><h2 dir="ltr"><span style="font-size:16pt;font-family:Arial;font-weight:400;">Meeting notes</span></h2><p dir="ltr"><span style="font-weight:700;">Attendees:</span><span style="font-weight:400;"> Leela, Mohan</span></p><ul><li dir="ltr" aria-level="1"><p dir="ltr" role="presentation"><span>Ship v2</span></p></li><ul><li dir="ltr" aria-level="2"><p dir="ltr" role="presentation"><span>Fix login bug</span></p></li></ul><li dir="ltr" aria-level="1"><p dir="ltr" role="presentation"><span>Update docs</span></p></li></ul><br><div dir="ltr" align="left"><table style="border:none;border-collapse:collapse;"><colgroup><col width="200"><col width="200"></colgroup><tbody><tr><td style="border-left:solid #000000 1pt;border-right:solid #000000 1pt;border-bottom:solid #000000 1pt;border-top:solid #000000 1pt;vertical-align:top;padding:5pt"><p dir="ltr"><span>Task</span></p></td><td style="border-left:solid #000000 1pt;border-right:solid #000000 1pt;border-bottom:solid #000000 1pt;border-top:solid #000000 1pt;vertical-align:top;padding:5pt"><p dir="ltr"><span>Owner</span></p></td></tr><tr><td style="border-left:solid #000000 1pt;border-right:solid #000000 1pt;border-bottom:solid #000000 1pt;border-top:solid #000000 1pt;vertical-align:top;padding:5pt"><p dir="ltr"><span>Docs</span></p></td><td style="border-left:solid #000000 1pt;border-right:solid #000000 1pt;border-bottom:solid #000000 1pt;border-top:solid #000000 1pt;vertical-align:top;padding:5pt"><p dir="ltr"><span>Mohan</span></p></td></tr></tbody></table></div></b>`,
        expect: { inOrder: ['Meeting notes', 'Attendees', 'Leela, Mohan', 'Ship v2', 'Fix login bug', 'Update docs', 'Task', 'Owner', 'Docs', 'Mohan'], absent: ['**\n', '<colgroup', '<table'], depth: 2, cells: 4 } },

    // ---- A small copy from a web page ----
    { name: 'A single copied link keeps its address', html: `<meta charset='utf-8'><a href="https://example.com/reports/q3" style="color: rgb(26, 115, 232);">Quarterly report</a>`, plain: 'Quarterly report',
        expect: { inOrder: ['Quarterly report'], links: ['https://example.com/reports/q3'] } },
    { name: 'A link in one styled span keeps its address', html: `<meta charset='utf-8'><span style="font-family: Arial;">Read the <a href="https://example.com/guide">setup guide</a> first.</span>`, plain: 'Read the setup guide first.',
        expect: { inOrder: ['Read the', 'setup guide', 'first.'], links: ['https://example.com/guide'] } },
    { name: 'A single copied email link keeps its address', html: `<meta charset='utf-8'><a href="mailto:help@example.com">Write to support</a>`, plain: 'Write to support',
        expect: { inOrder: ['Write to support'], links: ['mailto:help@example.com'] } },
    { name: 'A copied link whose words are its address is not written twice', html: `<meta charset='utf-8'><a href="https://example.com/files/q3_report">https://example.com/files/q3_report</a>`, plain: 'https://example.com/files/q3_report',
        expect: { inOrder: ['https://example.com/files/q3_report'], links: ['https://example.com/files/q3_report'], absent: ['q3_report ('] } },
    { name: 'An email link whose words are the address is not written twice', html: '<div dir="ltr"><div>Write to <a href="mailto:help@example.com">help@example.com</a> for a copy.</div><div>Thanks</div></div>',
        expect: { inOrder: ['Write to', 'help@example.com', 'for a copy.'], links: ['mailto:help@example.com'], absent: ['help@example.com (', 'help@example.com (mailto'], skip: ['markdown'] } },
    // ---- Plain text ----
    { name: 'Plain text lines', plain: 'Ship to:\nAsha Menon\n12 Lake Road\nKochi 682001',
        expect: { inOrder: ['Ship to:', 'Asha Menon', '12 Lake Road', 'Kochi 682001'], separateLines: [['Ship to:', 'Asha Menon'], ['Asha Menon', '12 Lake Road']] } },
    { name: 'Plain text: wrapped prose flows, signature lines stay', plain: 'Thanks for sending the figures over. I went through the spreadsheet\nlast night and the totals for the southern region look right, but the\nnorthern numbers seem to be missing the October invoices.\n\nRegards,\nAsha Menon\nFinance, Example Ltd\n+91 98450 00000',
        expect: { inOrder: ['I went through the spreadsheet last night and the totals', 'Asha Menon', 'Finance, Example Ltd', '+91 98450 00000'], separateLines: [['Asha Menon', 'Finance'], ['Example Ltd', '+91']] } },
    { name: 'Plain text: wrapped lines that end in a full stop still flow', plain: 'The release went out last night and everything looks good so far.\nWe still need to update the docs. Can someone pick that up before the\nweekend?\n\nThanks,\nRavi',
        expect: { inOrder: ['looks good so far. We still need to update the docs. Can someone pick that up before the weekend?', 'Thanks,', 'Ravi'], separateLines: [['Thanks,', 'Ravi']], sameLine: [['so far.', 'We still']], skip: ['markdown', 'whatsapp'] } },
    { name: 'Plain text: two long sentences on their own lines stay apart', plain: 'I have tried to set up the mail tools for the office machines.\nHowever when I open the mail app I get an error about the profile.',
        expect: { inOrder: ['office machines.', 'However when I open'], separateLines: [['office machines.', 'However']] } },
    { name: 'Plain text: code keeps its exact line ends', plain: 'Run this:\n\n```\n./configure --prefix=/opt/app \\\n  --enable-tests\nmake\n```\n\nThen restart.',
        expect: { inOrder: ['Run this:', '--prefix=/opt/app \\ --enable-tests', 'make', 'Then restart.'], absent: ['\\  \n', 'tests  \n'] } },
    { name: 'Plain text with Outlook mojibake', plain: 'Donâ€™t forget the â€œquotesâ€\x9d please.\nThanks',
        expect: { inOrder: ['Don’t forget', '“quotes”'] } },
];
