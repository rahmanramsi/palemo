package dataset

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"math"
	"math/rand/v2"
	"strconv"
	"strings"
	"time"
	"uuid"
)

type source struct{ seed string }

func (s source) digest(kind string, n int) [32]byte {
	return sha256.Sum256([]byte(s.seed + "\x00" + kind + "\x00" + strconv.Itoa(n)))
}

func (s source) id(kind string, n int, at time.Time) uuid.UUID {
	d := s.digest(kind, n)
	var u uuid.UUID
	copy(u[6:], d[:10])
	var ms [8]byte
	binary.BigEndian.PutUint64(ms[:], uint64(at.UnixMilli())) //nolint:gosec
	copy(u[:6], ms[2:])
	u[6] = u[6]&0x0f | 0x70
	u[8] = u[8]&0x3f | 0x80
	return u
}

func (s source) token(kind string, n int) string {
	d := s.digest("token "+kind, n)
	return base64.RawURLEncoding.EncodeToString(d[:])
}

func (s source) rng(kind string) *rand.Rand {
	d := s.digest("rng "+kind, 0)
	return rand.New(rand.NewPCG(binary.BigEndian.Uint64(d[:8]), binary.BigEndian.Uint64(d[8:16]))) //nolint:gosec
}

var vocabulary = strings.Fields(`laporan anggaran jadwal kontrak data materi surat rencana evaluasi prosedur panduan kebijakan
target realisasi capaian proyek tugas dokumen berkas rapat agenda notulen vendor pelanggan cabang gudang stok barang
pembelian penjualan penagihan pembayaran faktur kas bank pajak audit risiko mutu layanan keluhan survei pelatihan
rekrutmen kehadiran cuti lembur gaji kinerja penilaian sasaran indikator mingguan bulanan triwulan tahunan harian
periksa susun kirim perbarui rapikan siapkan tinjau setujui catat hitung bandingkan ringkas sampaikan pantau
sistem aplikasi server jaringan perangkat lisensi akses akun keamanan cadangan pemulihan pembaruan instalasi
produk harga promosi kampanye pasar wilayah distribusi pengiriman armada rute bahan produksi mesin perawatan
konstruksi gambar desain revisi contoh ukuran warna label kemasan standar pedoman syarat izin perjanjian klausul
utama pendukung lanjutan awal akhir tambahan umum khusus internal eksternal pusat daerah bersama terpadu rutin`)

func words(r *rand.Rand, n int) string {
	var b strings.Builder
	for i := range n {
		if i > 0 {
			b.WriteByte(' ')
		}
		b.WriteString(vocabulary[r.IntN(len(vocabulary))])
	}
	return b.String()
}

const (
	documentVocabulary = 20_000
	ordinaryWordsStart = 1_000
)

func prose(r *rand.Rand, n int) string {
	var b strings.Builder
	for i := range n {
		if i > 0 {
			b.WriteByte(' ')
		}
		rank := int(math.Exp(r.Float64() * math.Log(documentVocabulary)))
		if k := rank - ordinaryWordsStart; k >= 0 && k < len(vocabulary) {
			b.WriteString(vocabulary[k])
		} else {
			b.WriteString("kata")
			b.WriteString(strconv.FormatInt(int64(rank), 36))
		}
	}
	return b.String()
}

func title(r *rand.Rand, limit int) string {
	n := 2 + r.IntN(6)
	if r.IntN(50) == 0 {
		n = 28
	}
	s := words(r, n)
	if len(s) > limit {
		s = strings.TrimSpace(s[:limit])
	}
	return strings.ToUpper(s[:1]) + s[1:]
}
