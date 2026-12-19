import { describe, expect, it } from 'vitest'
import { decodeStepString, formatStepReport, reportStep, StepIndexer } from './stepReport'

// An original assembly: one robot with two wheels and one screw, placed with transformations.
const assembly = `ISO-10303-21;
HEADER;
/* generator comment; with a semicolon */
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('a;b.step','',(''),(''),'','','');
FILE_SCHEMA(('AUTOMOTIVE_DESIGN'));
ENDSEC;
DATA;
#1=(GEOMETRIC_REPRESENTATION_CONTEXT(3)REPRESENTATION_CONTEXT('',''));
#2=CARTESIAN_POINT('',(0.,0.,0.));
#3=AXIS2_PLACEMENT_3D('',#2,$,$);
#10=PRODUCT('robot','robot','',());
#11=PRODUCT_DEFINITION_FORMATION('','',#10);
#12=PRODUCT_DEFINITION('','',#11,$);
#13=PRODUCT_DEFINITION_SHAPE('','',#12);
#14=SHAPE_REPRESENTATION('',(#3),#1);
#15=SHAPE_DEFINITION_REPRESENTATION(#13,#14);
#20=PRODUCT('wheel','O''Brien;wheel \\X2\\00E9\\X0\\','',());
#21=PRODUCT_DEFINITION_FORMATION_WITH_SPECIFIED_SOURCE('','',#20,.NOT_KNOWN.);
#22=PRODUCT_DEFINITION('','',#21,$);
#23=PRODUCT_DEFINITION_SHAPE('','',#22);
#24=SHAPE_REPRESENTATION('',(#3),#1);
#25=SHAPE_DEFINITION_REPRESENTATION(#23,#24);
#26=ADVANCED_BREP_SHAPE_REPRESENTATION('',(#27),#1);
#27=MANIFOLD_SOLID_BREP('',#28);
#28=CLOSED_SHELL('',(#29));
#29=ADVANCED_FACE('',(),#30,.T.);
#30=PLANE('',#31);
#31=AXIS2_PLACEMENT_3D('',#32,$,$);
#32=CARTESIAN_POINT('',(1.,2.,3.));
#33=SHAPE_REPRESENTATION_RELATIONSHIP('','',#24,#26);
#40=PRODUCT('screw','screw','',());
#41=PRODUCT_DEFINITION_FORMATION('','',#40);
#42=PRODUCT_DEFINITION('','',#41,$);
#43=PRODUCT_DEFINITION_SHAPE('','',#42);
#44=SHAPE_REPRESENTATION('',(#3),#1);
#45=SHAPE_DEFINITION_REPRESENTATION(#43,#44);
#46=ADVANCED_BREP_SHAPE_REPRESENTATION('',(#47),#1);
#47=MANIFOLD_SOLID_BREP('',#48);
#48=CLOSED_SHELL('',(#49,#50));
#49=ADVANCED_FACE('',(),#30,.T.);
#50=ADVANCED_FACE('',(),#51,.F.);
#51=PLANE('',#3);
#52=SHAPE_REPRESENTATION_RELATIONSHIP('','',#44,#46);
#60=NEXT_ASSEMBLY_USAGE_OCCURRENCE('1','wheel:1','',#12,#22,$);
#61=NEXT_ASSEMBLY_USAGE_OCCURRENCE('2','wheel:2','',#12,#22,$);
#62=NEXT_ASSEMBLY_USAGE_OCCURRENCE('3','screw:1','',#12,#42,$);
#63=(REPRESENTATION_RELATIONSHIP('','',#24,#14)REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#64)SHAPE_REPRESENTATION_RELATIONSHIP());
#64=ITEM_DEFINED_TRANSFORMATION('','',#3,#31);
ENDSEC;
END-ISO-10303-21;
`

const bytes = new TextEncoder().encode(assembly)

function index(chunk = bytes.length) {
  const indexer = new StepIndexer()
  for (let i = 0; i < bytes.length; i += chunk) indexer.push(bytes.subarray(i, i + chunk))
  return indexer.finish()
}

function scan(text: string) {
  const indexer = new StepIndexer()
  indexer.push(new TextEncoder().encode(text))
  return indexer.finish()
}

describe('STEP size report', () => {
  it('attributes geometry to part definitions and counts uses', () => {
    const report = reportStep(index())
    expect(report.bytes).toBe(bytes.length)
    expect(report.entities).toBe(41)
    expect(report.faces).toBe(3)
    expect(report.missing).toBe(0)
    expect(report.geometry + report.shared + report.other).toBe(report.bytes)

    const byName = new Map(report.parts.map((part) => [part.name, part]))
    expect([...byName.keys()].sort()).toEqual(["O'Brien;wheel é", 'robot', 'screw'])
    expect(byName.get('robot')).toMatchObject({ uses: 1, faces: 0 })
    expect(byName.get("O'Brien;wheel é")).toMatchObject({ uses: 2, faces: 1 })
    expect(byName.get('screw')).toMatchObject({ uses: 1, faces: 2 })
    // The placement relationship must not hand the wheel's geometry to the robot.
    expect(byName.get('robot')?.bytes).toBeLessThan(byName.get('screw')?.bytes ?? 0)
    // #30 is used by both wheel and screw faces, so it is shared rather than owned.
    expect(report.shared).toBeGreaterThan(0)
  })

  it('merges sibling occurrences in the assembly tree', () => {
    const [root, ...rest] = reportStep(index()).tree
    expect(rest).toEqual([])
    expect(root?.name).toBe('robot')
    expect(root?.faces).toBe(3)
    expect(root?.children.map((c) => [c.name, c.count, c.faces])).toEqual(
      expect.arrayContaining([
        ["O'Brien;wheel é", 2, 1],
        ['screw', 1, 2],
      ]),
    )
  })

  it('gives the same result for any chunk partition', () => {
    const whole = reportStep(index())
    for (const chunk of [1, 2, 7, 64]) expect(reportStep(index(chunk))).toEqual(whole)
  })

  it('estimates the bytes removed by a name pattern', () => {
    const report = reportStep(index(), /screw/i)
    const screw = report.parts.find((part) => part.name === 'screw')
    expect(report.removal).toEqual({
      pattern: 'screw',
      parts: 1,
      bytes: screw?.bytes,
      faces: 2,
      remaining: bytes.length - (screw?.bytes ?? 0),
    })
    const text = formatStepReport(report, { name: 'robot.step', limit: 1, top: 2, depth: 2 })
    expect(text).toContain('robot.step')
    expect(text).toContain('×2')
    expect(text).toContain('… 1 more parts')
    expect(text).toContain('/screw/i')
  })

  it('decodes STEP string escapes', () => {
    expect(decodeStepString('a\\X2\\00E900FC\\X0\\b\\X\\E9\\\\')).toBe('aéübé\\')
  })

  it('rejects truncated, duplicate and empty input', () => {
    expect(() => scan("DATA;\n#1=CARTESIAN_POINT('',(0.,0.")).toThrow(/truncated/)
    expect(() => scan("DATA;\n#1=PRODUCT('a;")).toThrow(/truncated/)
    expect(() => scan('#1=PLANE($);\n#1=PLANE($);')).toThrow(/Duplicate STEP entity #1/)
    expect(() => scan('#1=PLANE($));')).toThrow(/Unbalanced/)
    expect(() => scan('#0=PLANE($);')).toThrow(/Duplicate STEP entity #0/)
    expect(() => scan('#999999999=PLANE($);')).toThrow(/too large/)
    expect(() => scan('ISO-10303-21;\nHEADER;\nENDSEC;')).toThrow(/No STEP entities/)
  })

  it('merges copies that share a name', () => {
    const part = (id: number, name: string) =>
      `#${id}=PRODUCT('${name}','${name}','',());#${id + 1}=PRODUCT_DEFINITION_FORMATION('','',#${id});#${id + 2}=PRODUCT_DEFINITION('','',#${id + 1},$);`
    const text = [
      part(10, 'robot'),
      part(20, 'motor'),
      part(30, 'motor'),
      "#40=NEXT_ASSEMBLY_USAGE_OCCURRENCE('1','motor:1','',#12,#22,$);",
      "#41=NEXT_ASSEMBLY_USAGE_OCCURRENCE('2','motor:2','',#12,#32,$);",
    ].join('\n')
    const [root] = reportStep(scan(text)).tree
    expect(root?.children).toHaveLength(1)
    expect(root?.children[0]).toMatchObject({ name: 'motor', count: 2, copies: 2 })
  })

  it('counts references to missing entities', () => {
    expect(reportStep(scan('#1=PLANE(#2);')).missing).toBe(1)
  })
})
