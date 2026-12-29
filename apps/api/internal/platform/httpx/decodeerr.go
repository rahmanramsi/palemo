package httpx

func ClassifyJSONDecodeError(err error) error {
	if err == nil {
		return nil
	}
	return decodeError(err)
}
