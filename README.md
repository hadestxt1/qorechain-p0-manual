# Matriks manual QoreChain P0 (Agung eksekusi, Power verifikasi)
1. Di Codespace: buat folder qore-test, npm init -y, npm i @qorechain/sdk@0.16.1
2. Buat akun testnet A/B dari SDK, simpan mnemonic sendiri, jangan kirim ke siapa pun.
3. Claim faucet dashboard.qorechain.io/faucet ke A, transfer kecil A ke B.
4. Cek saldo A/B + status PQC (harus belum terdaftar), catat.
5. Tes penentu satu-satu, catat tx hash + kode hasil persis:
   a. Legacy MsgRegisterPQCKey dari A tanpa proof-of-possession
   b. V2 register tanpa PoP
   c. V2 PoP invalid
6. Ada yang diterima = berhenti, kirim tx hash ke Power.
7. Positive control terakhir: registrasi valid PoP benar harus diterima.
Testnet saja, akun sendiri, jangan mainnet, jangan sentuh akun orang lain.
