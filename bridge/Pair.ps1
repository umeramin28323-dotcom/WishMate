$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$form = New-Object Windows.Forms.Form
$form.Text = 'WishMate | Pair secondary WhatsApp'
$form.ClientSize = New-Object Drawing.Size(465,185)
$form.StartPosition = 'CenterScreen'
$form.TopMost = $true
$label = New-Object Windows.Forms.Label
$label.Text = 'Type the private code from your phone or paste it with Ctrl+V.'
$label.SetBounds(16,15,435,26)
$box = New-Object Windows.Forms.TextBox
$box.UseSystemPasswordChar = $true
$box.SetBounds(16,45,430,28)
$status = New-Object Windows.Forms.Label
$status.SetBounds(16,80,430,32)
$status.Text = '0 / 32 characters'
$show = New-Object Windows.Forms.CheckBox
$show.Text = 'Show code'
$show.SetBounds(16,125,130,32)
$show.Add_CheckedChanged({ $box.UseSystemPasswordChar = -not $show.Checked })
$next = New-Object Windows.Forms.Button
$next.Text = 'Continue'
$next.SetBounds(290,125,155,36)
$next.Enabled = $false
$next.DialogResult = 'OK'
$form.AcceptButton = $next
$box.Add_TextChanged({
  $value = $box.Text -replace '\s',''
  $next.Enabled = $value -match '^[a-f0-9]{32}$'
  $status.Text = "$($value.Length) / 32 characters"
  if ($value -match '[^a-f0-9]') { $status.Text += '   Use only 0-9 and A-F.' }
})
$form.Controls.AddRange(@($label,$box,$status,$show,$next))
try {
  if ($form.ShowDialog() -ne 'OK') { exit 0 }
  $env:WISHMATE_PC_CODE = ($box.Text -replace '\s','').ToLowerInvariant()
} finally {
  $form.Dispose()
}
try { node "$PSScriptRoot\index.mjs" }
finally { Remove-Item Env:WISHMATE_PC_CODE -ErrorAction SilentlyContinue }
