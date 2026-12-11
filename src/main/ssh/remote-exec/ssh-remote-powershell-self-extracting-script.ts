import { gzipSync } from 'node:zlib'

/** Prefix bootstrap variables so payload scripts cannot shadow them. */
export function selfExtractingPowerShellScript(script: string): string {
  const payload = gzipSync(Buffer.from(script, 'utf-8'), { level: 9 }).toString('base64')
  return [
    `$ConidiaScriptBytes = [Convert]::FromBase64String('${payload}')`,
    '$ConidiaScriptMemory = New-Object System.IO.MemoryStream -ArgumentList (,$ConidiaScriptBytes)',
    '$ConidiaScriptGzip = New-Object System.IO.Compression.GZipStream -ArgumentList $ConidiaScriptMemory, ([System.IO.Compression.CompressionMode]::Decompress)',
    '$ConidiaScriptReader = New-Object System.IO.StreamReader -ArgumentList $ConidiaScriptGzip, ([System.Text.Encoding]::UTF8)',
    '$ConidiaScriptText = $ConidiaScriptReader.ReadToEnd()',
    '$ConidiaScriptReader.Dispose()',
    'Invoke-Expression $ConidiaScriptText'
  ].join('\n')
}
