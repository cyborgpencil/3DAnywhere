# Desktop 1280 x 720 & inner-screen 752 x 835 mockups for unified Export + Share across all formats.
# Generates project-files-03..06 HTML files; render via design/mockup-kit/render_v2.py.
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MOCKUP_KIT = os.path.abspath(os.path.join(HERE, '..', '..', 'mockup-kit'))
SPB2_MOCKUPS = os.path.abspath(os.path.join(HERE, '..', '..', 'sketch-part-batch2', 'mockups'))
sys.path.insert(0, MOCKUP_KIT)
sys.path.insert(0, SPB2_MOCKUPS)

from desktop_kit import (  # noqa: E402
    LIT_BG,
    OBLIQUE,
    SLIDERS,
    TRIAD,
    cube_block,
    left_rail_live,
    part_svg,
    pill,
    right_rail_live,
    tabs,
    write,
)
from spb2_kit import SPB_CSS, inner_pg, pg, sel_bar  # noqa: E402

S, C = 4.2, (560, 388)

SHARE_CSS = '''
.fmenu{position:absolute;z-index:26;right:72px;bottom:52px;width:256px;background:#262a2ef2;border:1px solid #454d56;border-radius:14px;padding:7px;box-shadow:0 14px 40px #000b;display:flex;flex-direction:column;gap:2px;font-size:12px}
.fmenu__proj{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;color:var(--txt);padding:4px 8px 6px;border-bottom:1px solid var(--line);margin-bottom:2px}
.fmenu__hd{font-size:10px;font-weight:700;letter-spacing:.08em;color:var(--dim);padding:6px 8px 2px;text-transform:uppercase}
.fmenu__item{display:flex;align-items:center;justify-content:space-between;padding:7px 9px;border-radius:8px;color:var(--txt)}
.fmenu__toggle{display:flex;align-items:center;justify-content:space-between;padding:7px 9px;border-radius:8px;background:#ffffff0d;color:var(--txt)}
.fmenu__chk{font-size:10px;font-weight:700;padding:2px 7px;border-radius:999px;background:#2ec4c626;color:var(--tq);border:1px solid #2ec4c666}
.splitrow{display:flex;align-items:stretch;gap:4px}
.splitrow__main{flex:1;min-width:0;display:flex;align-items:center;justify-content:space-between;padding:7px 9px;border-radius:8px;color:var(--txt);background:transparent}
.splitrow__main.hov{background:#2ec4c61a;color:var(--tq)}
.splitrow__share{flex-shrink:0;min-width:60px;padding:0 10px;border-radius:8px;border:1px solid #48525c;background:#2f3439;color:var(--txt);font-size:11.5px;font-weight:600;display:inline-flex;align-items:center;justify-content:center}
.splitrow__share.act{border-color:var(--tq);background:#2ec4c624;color:var(--tq)}
.svgdlg{position:absolute;z-index:28;left:50%;top:48%;transform:translate(-50%,-50%);width:430px;background:#262a2ef5;border:1px solid #485058;border-radius:16px;padding:13px 15px;box-shadow:0 16px 44px #000c}
.svgdlg__hd{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}
.svgdlg__title{font-size:13.5px;font-weight:700;color:var(--txt)}
.svgdlg__sub{font-size:11px;color:var(--dim)}
.svgdlg__row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:7px 0;font-size:12px;color:var(--dim)}
.svgdlg__seg{display:flex;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:2px;gap:2px}
.svgdlg__seg span{padding:4px 9px;border-radius:6px;font-size:11.5px;color:var(--dim)}
.svgdlg__seg span.on{background:#2ec4c626;color:var(--tq);font-weight:600}
.svgdlg__field{min-width:170px;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:5px 9px;color:var(--txt);font-weight:600;text-align:right;font-size:12px}
.svgdlg__btns{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}
.svgdlg__btn{min-height:31px;padding:0 12px;border-radius:9px;border:1px solid var(--line);background:var(--panel2);color:var(--txt);font-size:12px;font-weight:600;display:inline-flex;align-items:center;justify-content:center;gap:5px}
.svgdlg__btn.share{border-color:var(--tq);background:#2ec4c620;color:var(--tq)}
.svgdlg__btn.ok{background:var(--tq);border-color:var(--tq);color:#121517;font-weight:700}
.toast{position:absolute;z-index:30;left:50%;transform:translateX(-50%);top:88px;background:#1f252af2;border:1px solid var(--tq);color:var(--txt);padding:8px 15px;border-radius:12px;font-size:12px;font-weight:600;box-shadow:0 8px 24px #000a}
.toast b{color:var(--tq)}
.toast.fb{top:134px;border-color:#5a6570;color:#dce3e9;background:#262b30f2;font-weight:500}
.inner-fmenu{position:absolute;z-index:26;left:416px;right:74px;bottom:78px;background:#262a2ef5;border:1px solid #454d56;border-radius:14px;padding:8px;box-shadow:0 14px 40px #000c;display:flex;flex-direction:column;gap:4px;font-size:12.5px}
.inner-fmenu .fmenu__toggle,.inner-fmenu .splitrow__main,.inner-fmenu .splitrow__share{min-height:44px;box-sizing:border-box}
.inner-fmenu .splitrow__share{min-width:68px;font-size:12px}
.foldline{position:absolute;top:0;bottom:0;left:375px;width:2px;border-left:1px dashed #2ec4c644;pointer-events:none;z-index:15}
.foldtag{position:absolute;top:68px;left:384px;font-size:10px;color:#2ec4c6aa;font-weight:600}
'''


def desktop_pg(*parts):
    return pg(*parts).replace('</style>', SPB_CSS + SHARE_CSS + '</style>', 1)


def split_row(label, main_cls='', share_cls=''):
    return (
        '<div class="splitrow">'
        f'<div class="splitrow__main{main_cls}"><span>{label}</span></div>'
        f'<div class="splitrow__share{share_cls}">Share…</div>'
        '</div>'
    )


def build_export_rows(highlight_share=''):
    return (
        split_row('Export .3da', share_cls=' act' if highlight_share == '3da' else '')
        + '<div class="fmenu__toggle"><span>Lay flat for 3D print</span><span class="fmenu__chk">ON</span></div>'
        + split_row('Export STL', main_cls=' hov' if highlight_share == 'stl' else '', share_cls=' act' if highlight_share == 'stl' else '')
        + split_row('Export 3MF', share_cls=' act' if highlight_share == '3mf' else '')
        + split_row('Export STEP', share_cls=' act' if highlight_share == 'step' else '')
        + '<div class="fmenu__item"><span>Import SVG…</span><span class="kbd">Ctrl+I</span></div>'
        + split_row('Export sketch as SVG…', share_cls=' act' if highlight_share == 'svg' else '')
        + '<div class="fmenu__item"><span>Export for machine…</span></div>'
    )


def frame_03_files_desktop():
    menu = (
        '<div class="fmenu">'
        '<div class="fmenu__proj"><span>Bracket.3da</span><span style="color:var(--dim);font-size:11px">×</span></div>'
        '<div class="fmenu__hd">FILES</div>'
        '<div class="fmenu__item"><span>Projects…</span></div>'
        '<div class="fmenu__item"><span>New project</span></div>'
        '<div class="fmenu__item"><span>Open / Import…</span></div>'
        '<div class="fmenu__item"><span>Rename…</span></div>'
        '<div class="fmenu__item"><span>Duplicate</span></div>'
        '<div class="fmenu__item"><span>Delete…</span></div>'
        + build_export_rows(highlight_share='stl')
        + '</div>'
    )
    return desktop_pg(
        part_svg('lit', s=S, c=C),
        pill('Bracket · Part 1 · Select'),
        left_rail_live('part'),
        right_rail_live('part', on='Select'),
        SLIDERS,
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(),
        sel_bar('Auto'),
        menu,
        '<div class="note" style="left:110px;top:490px;width:300px"><b>1</b>Every export format (.3da, STL, 3MF, STEP, SVG) offers a companion <strong>Share…</strong> action alongside download export.</div>',
        '<div class="note" style="left:110px;top:568px;width:300px"><b>2</b><strong>Lay flat for 3D print: ON</strong> rotates STL &amp; 3MF exports flat for both Download and Share.</div>',
    )


def frame_04_settings_svg_desktop():
    settings_panel = (
        '<div class="fmenu" style="opacity:.9">'
        '<div class="fmenu__proj"><span>Settings</span><span style="color:var(--dim);font-size:11px">×</span></div>'
        '<div class="fmenu__hd">PROJECT</div>'
        '<div class="fmenu__item"><span>Save</span></div>'
        '<div class="fmenu__item"><span>Save As…</span></div>'
        + build_export_rows(highlight_share='svg')
        + '</div>'
    )
    dlg = (
        '<div class="svgdlg">'
        '<div class="svgdlg__hd"><span class="svgdlg__title">Export SVG</span>'
        '<span class="svgdlg__sub">1 sketch · 4 entities</span></div>'
        '<div class="svgdlg__row"><span>What</span>'
        '<div class="svgdlg__seg"><span class="on">Active sketch</span><span>All visible</span></div></div>'
        '<div class="svgdlg__row"><span>File name</span><div class="svgdlg__field">bracket-profile.svg</div></div>'
        '<div class="svgdlg__row"><span>Units</span>'
        '<div class="svgdlg__seg"><span class="on">mm</span><span>in</span><span>px</span></div></div>'
        '<div class="svgdlg__row"><span>Curves</span>'
        '<div class="svgdlg__seg"><span class="on">Native</span><span>Polylines</span></div></div>'
        '<div class="svgdlg__btns">'
        '<div class="svgdlg__btn">Cancel</div>'
        '<div class="svgdlg__btn share">Share…</div>'
        '<div class="svgdlg__btn ok">Export</div>'
        '</div></div>'
    )
    return desktop_pg(
        part_svg('lit', s=S, c=C),
        pill('Bracket · Sketch 1 · Export SVG'),
        left_rail_live('sketch'),
        right_rail_live('part', on='Select'),
        SLIDERS,
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(),
        settings_panel,
        dlg,
        '<div class="note" style="left:108px;top:520px;width:295px"><b>3</b>Export SVG dialog exposes <strong>Share…</strong> next to <strong>Export</strong> using customized SVG options (MIME <code>image/svg+xml</code>).</div>',
    )


def frame_05_share_toast_desktop():
    return desktop_pg(
        part_svg('lit', s=S, c=C),
        pill('Bracket · Part 1 · Select'),
        left_rail_live('part'),
        right_rail_live('part', on='Select'),
        SLIDERS,
        cube_block(OBLIQUE, 'Persp'),
        TRIAD,
        tabs(),
        sel_bar('Auto'),
        '<div class="toast">Shared <b>Bracket.stl</b> (laid flat)</div>',
        '<div class="toast fb">Share unsupported — downloaded Bracket.stl</div>',
        '<div class="note" style="left:120px;top:495px;width:320px"><b>4</b>Web Share success shows confirmation toast; user cancel (<code>AbortError</code>) closes silently; unsupported browsers download + toast.</div>',
    )


def frame_06_inner_files():
    inner_menu = (
        '<div class="inner-fmenu">'
        '<div class="fmenu__proj"><span>Bracket.3da</span><span style="color:var(--dim);font-size:12px">×</span></div>'
        '<div class="fmenu__hd">EXPORT &amp; SHARE</div>'
        + split_row('Export .3da', share_cls=' act')
        + '<div class="fmenu__toggle"><span>Lay flat for 3D print</span><span class="fmenu__chk">ON</span></div>'
        + split_row('Export STL', share_cls=' act')
        + split_row('Export 3MF')
        + split_row('Export STEP')
        + split_row('Export sketch as SVG…', share_cls=' act')
        + '</div>'
    )
    inner_tabs = (
        '<div class="tabs">'
        '<span class="tab">Ex1</span><span class="tab">Ho1</span>'
        '<span class="tab sel" style="margin-left:auto;border-color:var(--tq);color:var(--tq)">Files</span>'
        '</div>'
    )
    return inner_pg(
        f'<style>{SPB_CSS}{SHARE_CSS}</style>'
        + part_svg('lit', s=3.2, c=(240, 410))
        + '<div class="pill">Bracket · <b>Files · Share</b></div>'
        + '<div class="foldline"></div><div class="foldtag">Fold 376 px</div>'
        + inner_tabs
        + inner_menu
        + '<div class="note" style="left:24px;top:68px;width:320px"><b>5</b>On the inner screen, Files &amp; Settings export rows stay right of the x = 376 px fold with ≥ 44 px Download and Share… touch targets.</div>'
    )


def main():
    write(HERE, 'project-files-03-export-share-files-desktop', frame_03_files_desktop())
    write(HERE, 'project-files-04-export-share-settings-svg-desktop', frame_04_settings_svg_desktop())
    write(HERE, 'project-files-05-export-share-toast-desktop', frame_05_share_toast_desktop())
    write(HERE, 'project-files-06-export-share-inner', frame_06_inner_files())


if __name__ == '__main__':
    main()
