"""Google Play images: `python3 gen.py` in this folder. Screens in screens-src/*.jpg are app captures at 1080x2424."""
import pathlib, subprocess, sys
here = pathlib.Path(__file__).resolve().parent
css = """@font-face{font-family:I;src:url(Inter-300.ttf);font-weight:300}@font-face{font-family:I;src:url(Inter-400.ttf);font-weight:400}@font-face{font-family:G;src:url(EBGaramond-400-Italic.ttf)}
*{margin:0;box-sizing:border-box}body{width:1080px;height:1920px;overflow:hidden;position:relative;font-family:I;background:#f4f1ed;color:#111}
.logo{height:60px}.dark{filter:invert(1)}.over{font-family:G;font-size:54px;line-height:1.2;color:#4a4a4a}h1{font-weight:300;font-size:96px;line-height:1.04;letter-spacing:-.035em}
.top{position:absolute;top:104px;left:84px;right:84px}.top .over{margin-top:56px}.top h1{margin-top:4px}
.phone{position:absolute;left:160px;top:620px;width:760px;height:1712px;border-radius:92px;background:#111;padding:18px}.phone img{width:100%;height:100%;object-fit:cover;border-radius:75px;display:block}
.full{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.shade{position:absolute;inset:0;background:linear-gradient(rgb(27 21 17/.45),transparent 25%,transparent 45%,rgb(27 21 17/.85))}"""
screens = [
    ("02", "inicio.jpg", "Todos os dias", "Seu dia começa aqui"),
    ("03", "movimento.jpg", "Treino, yoga e pilates", "Tudo o que cabe na sua semana"),
    ("04", "nutricao.jpg", "Comida boa", "O cardápio da semana, pronto"),
    ("05", "meditar.jpg", "Uma pausa", "Dez minutos só&nbsp;para&nbsp;você"),
    ("06", "progresso.jpg", "No seu ritmo", "Veja o quanto já&nbsp;andou"),
]
pages = {"fitgen-screen-01": (1080, 1920, """<img class=full src=dupla.jpg style="object-position:50% 30%"><div class=shade></div>
<img class=logo src=logo-wordmark.png style="position:absolute;top:104px;left:50%;transform:translateX(-50%);height:76px">
<div style="position:absolute;left:84px;right:84px;bottom:120px;color:#fff"><p class=over style="color:#fff;font-size:62px">No ritmo da sua semana</p><h1 style="font-size:128px">Movimento, comida e calma</h1></div>""")}
for n, img, over, title in screens:
    pages[f"fitgen-screen-{n}"] = (1080, 1920, f"<div class=top><img class='logo dark' src=logo-wordmark.png><p class=over>{over}</p><h1>{title}</h1></div><div class=phone><img src=screens-src/{img}></div>")
pages["fitgen-feature-graphic"] = (1024, 500, """<style>body{width:1024px;height:500px;background:#1b1511}</style><img class=full src=dupla.jpg style="left:auto;right:0;width:560px;object-position:50% 22%">
<div class=full style="background:linear-gradient(90deg,#1b1511 45%,rgb(27 21 17/0) 74%)"></div><div style="position:absolute;left:64px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;color:#fff">
<img src=logo-wordmark.png style="height:50px;width:max-content"><p class=over style="color:#fff;font-size:30px;margin-top:44px">No ritmo da sua semana</p><h1 style="font-size:60px">Movimento,<br>comida e calma</h1></div>""")
for name, (w, h, body) in pages.items():
    page = here / f"{name}.html"
    page.write_text(f"<!doctype html><meta charset=utf-8><style>{css}</style><body>{body}")
    subprocess.run(["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "--headless=new", "--hide-scrollbars", "--force-device-scale-factor=1", f"--window-size={w},{h}", "--virtual-time-budget=3000", f"--screenshot={here.parent / (name + '.png')}", page.as_uri()], stderr=subprocess.DEVNULL, timeout=60)
    page.unlink()
