package richdoc

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"

	"github.com/palemo/palemo/api/internal/docx"
)

const (
	MaxImportedPictureBytes = 128 << 20

	maxPictureArea = 100_000_000
)

type Picture struct {
	MediaType string
	Bytes     []byte
}

var pictureExtensions = map[string]string{"image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp"}

func NewPicture(data []byte) (string, Picture, error) {
	kind := docx.SniffImage(data[:min(len(data), 512)])
	if kind == "" {
		return "", Picture{}, fmt.Errorf("%w: image type", ErrRejected)
	}
	width, height := pictureSize(data, kind)
	if width < 1 || height < 1 || width > maxPictureArea/height {
		return "", Picture{}, fmt.Errorf("%w: image size", ErrRejected)
	}
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:16]) + "." + pictureExtensions[kind], Picture{MediaType: kind, Bytes: data}, nil
}

func pictureSize(data []byte, kind string) (width, height int) {
	if kind == "image/webp" {
		return webpSize(data)
	}
	size, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return 0, 0
	}
	return size.Width, size.Height
}

func webpSize(data []byte) (width, height int) {
	const header = 30
	if len(data) < header || string(data[:4]) != "RIFF" || string(data[8:12]) != "WEBP" {
		return 0, 0
	}
	switch b := data[20:]; string(data[12:16]) {
	case "VP8X":
		return 1 + (int(b[4]) | int(b[5])<<8 | int(b[6])<<16), 1 + (int(b[7]) | int(b[8])<<8 | int(b[9])<<16)
	case "VP8L":
		bits := binary.LittleEndian.Uint32(b[1:])
		if b[0] == 0x2f {
			return 1 + int(bits&0x3fff), 1 + int(bits>>14&0x3fff)
		}
	case "VP8 ":
		if b[3] == 0x9d && b[4] == 0x01 && b[5] == 0x2a {
			return int(binary.LittleEndian.Uint16(b[6:]) & 0x3fff), int(binary.LittleEndian.Uint16(b[8:]) & 0x3fff)
		}
	}
	return 0, 0
}
