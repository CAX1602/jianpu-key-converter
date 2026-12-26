import os
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
FIX = os.path.join(HERE, 'fixtures')
os.makedirs(FIX, exist_ok=True)


def n(step, octave, dur, ntype, alter=None, extra='', chord=False, dots=0):
    c = '<chord/>' if chord else ''
    a = '<alter>%d</alter>' % alter if alter is not None else ''
    d = '<dot/>' * dots
    return ('<note>%s<pitch><step>%s</step>%s<octave>%d</octave></pitch>'
            '<duration>%d</duration><type>%s</type>%s%s</note>' % (c, step, a, octave, dur, ntype, d, extra))


def make_xml():
    m = []
    beams = ['begin', 'continue', 'continue', 'end', 'begin', 'continue', 'continue', 'end']
    ev1 = []
    steps = [('G', 4, None), ('A', 4, None), ('B', 4, None), ('C', 5, None),
             ('D', 5, None), ('E', 5, None), ('F', 5, 1), ('G', 5, None)]
    for (st, oc, al), b in zip(steps, beams):
        ev1.append(n(st, oc, 2, 'eighth', alter=al, extra='<beam number="1">%s</beam>' % b))
    m.append('<measure number="61"><attributes><divisions>4</divisions><key><fifths>1</fifths><mode>major</mode></key>'
             '<time><beats>4</beats><beat-type>4</beat-type></time></attributes>'
             '<direction><direction-type><dynamics><p/></dynamics></direction-type>'
             '<direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>192</per-minute></metronome></direction-type>'
             '</direction>' + ''.join(ev1) + '</measure>')

    m.append('<measure number="62">'
             + n('D', 5, 6, 'quarter', dots=1, extra='<notations><slur type="start" number="1"/></notations>')
             + n('C', 5, 1, '16th', extra='<notations><slur type="stop" number="1"/></notations>')
             + n('A', 4, 1, '16th')
             + n('B', 4, 4, 'quarter')
             + n('G', 4, 4, 'quarter', extra='<tie type="start"/><notations><tied type="start"/></notations>')
             + '</measure>')

    m.append('<measure number="63"><note><pitch><step>G</step><octave>4</octave></pitch><duration>16</duration>'
             '<type>whole</type><tie type="stop"/><notations><tied type="stop"/></notations></note>'
             '<note><chord/><pitch><step>B</step><octave>4</octave></pitch><duration>16</duration>'
             '<type>whole</type></note></measure>')

    m.append('<measure number="64"><attributes><measure-style><multiple-rest>4</multiple-rest></measure-style>'
             '</attributes></measure>')

    m.append('<measure number="65"><attributes><time><beats>3</beats><beat-type>4</beat-type></time></attributes>'
             '<direction><direction-type><dynamics><f/></dynamics></direction-type></direction>'
             + n('B', 4, 4, 'quarter', extra='<notations><articulations><accent/></articulations></notations>')
             + n('B', 4, 4, 'quarter', extra='<notations><articulations><accent/></articulations></notations>')
             + n('B', 4, 4, 'quarter', alter=-1, extra='<notations><articulations><accent/></articulations></notations>')
             + '</measure>')

    m.append('<measure number="66"><print new-system="yes"/>'
             '<attributes><time><beats>5</beats><beat-type>4</beat-type></time></attributes>'
             '<note><grace/><pitch><step>G</step><octave>4</octave><alter>1</alter></pitch></note>'
             + n('E', 4, 8, 'half') + n('G', 4, 4, 'quarter') + n('A', 4, 4, 'quarter') + n('D', 5, 4, 'quarter')
             + '</measure>')

    # fix grace pitch element order (step, alter, octave)
    m[-1] = m[-1].replace('<pitch><step>G</step><octave>4</octave><alter>1</alter></pitch>',
                          '<pitch><step>G</step><alter>1</alter><octave>4</octave></pitch>')

    body1 = '\n'.join(m)
    body2 = ('<measure number="1"><attributes><divisions>4</divisions><key><fifths>0</fifths></key>'
             '<time><beats>4</beats><beat-type>4</beat-type></time></attributes>'
             + n('C', 4, 16, 'whole') + '</measure>'
             '<measure number="2">' + n('D', 4, 8, 'half') + n('E', 4, 8, 'half') + '</measure>')
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<score-partwise version="4.0">'
            '<work><work-title>梆笛 测试谱</work-title></work>'
            '<part-list>'
            '<score-part id="P1"><part-name>梆笛</part-name></score-part>'
            '<score-part id="P2"><part-name>短膜笛</part-name></score-part>'
            '</part-list>'
            '<part id="P1">' + body1 + '</part>'
            '<part id="P2">' + body2 + '</part>'
            '</score-partwise>')


xml = make_xml()
with open(os.path.join(FIX, 'test_bangdi.musicxml'), 'w', encoding='utf-8') as f:
    f.write(xml)

container = ('<?xml version="1.0" encoding="UTF-8"?><container><rootfiles>'
             '<rootfile full-path="score/main.musicxml" media-type="application/vnd.recordare.musicxml+xml"/>'
             '</rootfiles></container>')
for name, comp in [('test_deflated.mxl', zipfile.ZIP_DEFLATED), ('test_stored.mxl', zipfile.ZIP_STORED)]:
    with zipfile.ZipFile(os.path.join(FIX, name), 'w', compression=comp) as z:
        z.writestr('META-INF/container.xml', container)
        z.writestr('score/main.musicxml', xml)
print('fixtures written:', sorted(os.listdir(FIX)))
