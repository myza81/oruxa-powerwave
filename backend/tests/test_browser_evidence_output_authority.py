"""Pre-execution source and real-path guards for browser evidence destinations."""
import json
import subprocess
import uuid
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parents[2]
WRITERS = ['browser-tests/calculated-channels-available-uat.spec.js', 'browser-tests/calculated-channels-available.spec.js', 'browser-tests/calculated-channels-context-performance.spec.js', 'browser-tests/calculated-channels-context-visual.spec.js', 'browser-tests/calculated-channels-context.spec.js', 'browser-tests/calculated-channels-editor-layout.spec.js', 'browser-tests/calculated-channels-editor.spec.js', 'browser-tests/calculated-channels-ic01-enabled-visual.spec.js', 'browser-tests/calculated-channels-ic01.spec.js', 'browser-tests/calculated-channels-ic03-compatibility.spec.js', 'browser-tests/calculated-channels-information-authority.spec.js', 'browser-tests/calculated-channels-layer1-views.spec.js', 'browser-tests/calculated-channels-navigator-visual.spec.js', 'browser-tests/calculated-channels-navigator.spec.js', 'browser-tests/calculated-channels-operands.spec.js', 'browser-tests/calculated-channels-operations-visual.spec.js', 'browser-tests/calculated-channels-operations.spec.js', 'browser-tests/calculated-channels-power-assignment.spec.js', 'browser-tests/calculated-channels-power-dropdown.spec.js', 'browser-tests/calculated-channels-power-lifecycle.spec.js', 'browser-tests/calculated-channels-power-performance.spec.js', 'browser-tests/calculated-channels-power-role-guards.spec.js', 'browser-tests/calculated-channels-power-selection.spec.js', 'browser-tests/calculated-channels-power-visual.spec.js', 'browser-tests/calculated-channels-presenter-transitions.spec.js', 'browser-tests/calculated-channels-rocof-quantity.spec.js', 'browser-tests/calculated-channels-shell.spec.js', 'browser-tests/calculated-channels-three-phase-assignment.spec.js', 'browser-tests/calculated-channels-three-phase-discovery.spec.js', 'browser-tests/calculated-channels-three-phase-guards.spec.js', 'browser-tests/calculated-channels-three-phase-lifecycle.spec.js', 'browser-tests/calculated-channels-three-phase-performance.spec.js', 'browser-tests/calculated-channels-three-phase-visual.spec.js', 'browser-tests/calculated-channels-validation-visual.spec.js', 'browser-tests/calculated-channels-inputs-performance.spec.js', 'browser-tests/calculated-channels-preview-performance.spec.js', 'browser-tests/calculated-channels-preview-visual.spec.js', 'browser-tests/calculated-channels-inputs-visual.spec.js', 'browser-tests/calculated-channels-validation.spec.js', 'browser-tests/calculated-channels-waveform-performance.spec.js', 'browser-tests/calculated-channels-waveform-visual.spec.js', 'browser-tests/hierarchical-channel-grouping-uat01.spec.js', 'browser-tests/hierarchical-channel-grouping.spec.js', 'browser-tests/rd1-d2-screenshots.spec.js', 'browser-tests/recording-details-toolbar.spec.js', 'browser-tests/support/calculated_channels_context.js', 'browser-tests/support/calculated_channels_power_assignment.js', 'browser-tests/support/calculated_channels_three_phase_assignment.js', 'browser-tests/support/calculated_channels_inputs.js', 'browser-tests/support/calculated_channels_validation.js']


def test_all_reviewed_fixed_writers_use_current_test_authority():
    for name in WRITERS:
        source = (ROOT / name).read_text(encoding="utf-8")
        assert "evidencePath" in source or "capture" in source, name
        # Fixed historical/trackable roots cannot remain in output code.
        for line in source.splitlines():
            if "path.resolve(__dirname" in line or "path.join(__dirname" in line:
                assert ".local-data" not in line and '"docs"' not in line and "'docs'" not in line and ".slice1-evidence" not in line, (name,line)
        assert "mkdirSync(out" not in source and "mkdirSync(folder" not in source


def test_existing_configurable_output_authorities_are_preserved():
    bindings = {
        'browser-tests/nf2_recording_details_nominal_frequency.spec.js': 'NF2_SCREENSHOT_DIR',
        'browser-tests/recording_timestamp_badge_modal.spec.js': 'TS_SHOT_DIR',
        'browser-tests/timestamp-display-standardisation.spec.js': 'TS_SHOT_DIR',
        'browser-tests/rms_control_cosmetic_refinement.spec.js': 'COSMETIC_OUT',
        'browser-tests/support/transport_diagnostics.js': 'PW_DIAGNOSTICS_DIR',
        'browser-tests/pu-side-provenance-presentation.spec.js': 'S5_SHOTS',
        'browser-tests/pu-voltage-base-side-retirement.spec.js': 'VBS_SHOTS',
    }
    for name, variable in bindings.items():
        assert 'process.env.' + variable in (ROOT / name).read_text(encoding='utf-8')


@pytest.mark.parametrize("mode", ["historical", "tracked", "previous", "parent", "external", "junction", "dangling-junction", "current-test", "repeated", "optional", "fresh"])
def test_evidence_destination_runtime_authority(mode):
    run_id = "guard-" + uuid.uuid4().hex[:12]
    program = r"""
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const {evidencePath,prepareEvidenceRun,assertEvidenceDestination,validateConfiguredOutputs,optionalOutputs}=require('./browser-tests/support/evidence_paths');
const [mode,id]=JSON.parse(fs.readFileSync(0,'utf8'));
const base=process.cwd(),root=path.join(base,'.local-data','pw-'+id),other=path.join(base,'.local-data','pw-'+id+'-other');
prepareEvidenceRun(root,id);prepareEvidenceRun(other,id+'-other');
process.env.PW_EVIDENCE_RUN_ROOT=root;process.env.PW_EVIDENCE_RUN_ID=id;
const info=n=>({project:{outputDir:root},outputPath:(...parts)=>path.join(root,n,...parts)});
function reject(action){let failed=false;try{action();}catch(e){failed=true;}if(!failed)throw Error('Unsafe destination accepted: '+mode);}
const sentinel=path.join(root,'capture-should-not-exist.png');
if(mode==='historical')reject(()=>assertEvidenceDestination(path.join(base,'.local-data','ic03-reconciliation','d01-metadata-matrix.json')));
if(mode==='tracked')reject(()=>assertEvidenceDestination(path.join(base,'docs','project-memory','evidence','bad.png')));
if(mode==='previous')reject(()=>assertEvidenceDestination(path.join(other,'bad.png')));
if(mode==='parent')reject(()=>evidencePath('../capture-should-not-exist.png',info('test')));
if(mode==='external')reject(()=>assertEvidenceDestination(path.join(path.parse(base).root,'bad.png')));
if(mode==='junction'||mode==='dangling-junction'){
 const link=path.join(root,'linked');
 const target=mode==='junction'?other:path.join(other,'empty-target');
 if(mode==='dangling-junction')fs.mkdirSync(target);
 if(process.platform==='win32')cp.execFileSync('cmd.exe',['/d','/c','mklink','/J',link,target],{stdio:'pipe'});
 else fs.symlinkSync(target,link,'dir');
 if(mode==='dangling-junction')fs.rmdirSync(target); // Empty task-owned target only.
 reject(()=>assertEvidenceDestination(path.join(link,'bad.png')));
}
if(mode==='current-test')reject(()=>assertEvidenceDestination(path.join(root,'different-test','bad.png'),info('actual-test')));
if(mode==='repeated'){
 const a=info('worker-1-test'),b=info('worker-2-test');
 const paths=[evidencePath('same.png',a),evidencePath('same.png',a),evidencePath('same.png',b)];
 if(new Set(paths).size!==3)throw Error('Capture collision');
 for(const name of paths)fs.writeFileSync(name,'independent evidence',{flag:'wx'});
 process.env.PW_EVIDENCE_RUN_ROOT=other;process.env.PW_EVIDENCE_RUN_ID=id+'-other';
 const second=evidencePath('same.png',{project:{outputDir:other},outputPath:(...parts)=>path.join(other,'worker-1-test',...parts)});
 fs.writeFileSync(second,'second run',{flag:'wx'});
 if(paths.some(name=>fs.readFileSync(name,'utf8')!=='independent evidence'))throw Error('Prior output overwritten');
}
if(mode==='optional')for(const name of optionalOutputs){validateConfiguredOutputs({[name]:path.join(root,'optional',name)});reject(()=>validateConfiguredOutputs({[name]:path.join(other,name)}));}
if(mode==='fresh'){reject(()=>prepareEvidenceRun(root,id));process.env.PW_EVIDENCE_RUN_ID='previous-run';reject(()=>assertEvidenceDestination(sentinel));}
if(fs.existsSync(sentinel))throw Error('Capture ran before rejection');
process.stdout.write(JSON.stringify({mode,root,other,rejectionBeforeCapture:true}));
"""
    result = subprocess.run(["node", "-e", program], input=json.dumps([mode,run_id]),
                            text=True, capture_output=True, cwd=ROOT)
    assert result.returncode == 0, result.stdout + result.stderr
    evidence = json.loads(result.stdout)
    assert evidence["rejectionBeforeCapture"]
