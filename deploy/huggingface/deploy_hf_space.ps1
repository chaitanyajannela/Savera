param(
    [Parameter(Mandatory = $true)]
    [string]$SpaceRepoId,  # e.g. "your-hf-username/savera"

    [Parameter(Mandatory = $false)]
    [string]$HfToken = $env:HF_TOKEN
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$PythonExe = Join-Path $RepoRoot "backend\.venv\Scripts\python.exe"

if (-not $HfToken) {
    Write-Host "Pass -HfToken '<your_hf_write_token>' or set `$env:HF_TOKEN first (get one free at https://huggingface.co/settings/tokens)." -ForegroundColor Yellow
    exit 1
}

$Env:HF_TOKEN = $HfToken

Write-Host "Creating/updating Hugging Face Docker Space '$SpaceRepoId'..." -ForegroundColor Cyan
& $PythonExe -c @"
import os
from pathlib import Path
from huggingface_hub import HfApi

api = HfApi(token=os.environ['HF_TOKEN'])
repo_id = '$SpaceRepoId'
root = Path(r'$RepoRoot')

api.create_repo(
    repo_id=repo_id,
    repo_type='space',
    space_sdk='docker',
    exist_ok=True,
    private=False,
)

# Upload Space metadata README + clean application sources
api.upload_file(
    path_or_fileobj=str(root / 'deploy' / 'huggingface' / 'README_SPACE.md'),
    path_in_repo='README.md',
    repo_id=repo_id,
    repo_type='space',
)

api.upload_folder(
    folder_path=str(root),
    repo_id=repo_id,
    repo_type='space',
    ignore_patterns=[
        'README.md',
        '.git/**',
        '.venv/**',
        'backend/.venv/**',
        '.local_runtime/**',
        'backend/.model_cache/**',
        'backend/uploads/**',
        'backend/web_dist/**',
        'backend/*.db',
        '*.db',
        '**/__pycache__/**',
        '**/.pytest_cache/**',
        '**/.ruff_cache/**',
        'mobile/node_modules/**',
        'mobile/.expo/**',
        '.env',
        '.env.*',
    ],
)
print('Uploaded SAVERA Space to: https://huggingface.co/spaces/' + repo_id)
"@
