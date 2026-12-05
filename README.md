# Vid Lote (versão de teste)

Editor de vídeo local: você arrasta o vídeo, escolhe o formato e a legenda, vê a prévia e gera.
Corta silêncios, põe legenda dinâmica (estilos Thiago Finch, Flávio Augusto, Fernando Luz, Tipográfico e outros),
zoom e movimento, câmera em quem fala, música, cor e biblioteca de apoio (imagens e vídeos que entram quando a fala cita o nome do arquivo).
Tudo roda no seu computador. Nenhum vídeo vem junto neste repositório.

## O que precisa
- Windows 10/11
- Python 3.11 ou mais novo
- ffmpeg no PATH (ex.: `winget install Gyan.FFmpeg`)

## Instalar
```
pip install -r requirements.txt
```
O Whisper baixa o modelo de transcrição sozinho na primeira legenda (o "medium" tem ~1,5 GB e é mais lento no processador).

## Abrir
Dê dois cliques em `iniciar.bat`. O navegador abre em http://127.0.0.1:8765.
Na primeira vez, crie um login (fica só no seu PC).

## Dicas
- Na tela de resultado, "Ajustar legenda" corrige palavras. Escreva em CAIXA ALTA a palavra que você quer destacada.
- "Sem efeitos sonoros" tira os cliques (para pôr os sons você mesmo no CapCut).
- Vídeos, músicas e projetos ficam na pasta `data` (fica só no seu PC).
