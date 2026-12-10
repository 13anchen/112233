$ErrorActionPreference = 'Stop'
$projectPath = Split-Path -Parent $PSScriptRoot
$libraryPath = Join-Path $projectPath '.local\ml\pythonlibs'
$pythonCommand = if ($env:HYDROLAB_PYTHON) { $env:HYDROLAB_PYTHON } else { 'py' }
$pythonArguments = if ($pythonCommand -eq 'py') { @('-3.11') } else { @() }
& $pythonCommand @pythonArguments -c 'import sys; print(sys.version)'
if ($LASTEXITCODE -ne 0) { throw '请先安装 Python 3.11（含 pip），然后重新运行。也可用 HYDROLAB_PYTHON 指定解释器。' }
New-Item -ItemType Directory -Path $libraryPath -Force | Out-Null
& $pythonCommand @pythonArguments -m pip install --target $libraryPath -r (Join-Path $projectPath 'requirements-ml.txt')
if ($LASTEXITCODE -ne 0) { throw '基础机器学习依赖安装失败，请检查网络后重试。' }
& $pythonCommand @pythonArguments -m pip install --target $libraryPath --no-deps torch==2.4.1 --index-url https://download.pytorch.org/whl/cpu
if ($LASTEXITCODE -ne 0) { throw 'PyTorch CPU 安装失败，请检查网络后重试。' }
# Torch's small Python dependencies are installed separately to avoid a second NumPy installation.
& $pythonCommand @pythonArguments -m pip install --target $libraryPath filelock typing-extensions networkx jinja2 fsspec sympy==1.13.1
if ($LASTEXITCODE -ne 0) { throw 'PyTorch 依赖安装失败。' }
& $pythonCommand @pythonArguments (Join-Path $projectPath 'server\ml_runner.py') --status
Write-Host '机器学习环境已准备。重新启动网页，在模型面板确认运行环境。'
