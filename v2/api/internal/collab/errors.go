package collab

import (
	"errors"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
)

func notFoundIfNoRows(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return apperr.ErrNotFound
	}
	return err
}

func ignoreMissing(err error) error {
	if errors.Is(err, apperr.ErrNotFound) {
		return nil
	}
	return err
}
