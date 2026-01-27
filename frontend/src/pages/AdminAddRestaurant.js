import { useState } from "react";
import { apiService } from "../api/apiClient";

function AdminAddRestaurant() {
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();

    try {
      await apiService.createRestaurant({
        name,
        address,
        phone,
      });

      setMessage("Restaurant added successfully");
      setName("");
      setAddress("");
      setPhone("");
    } catch (error) {
      setMessage(error.message);
    }
  };

  return (
    <div>
      <h2>Add Restaurant</h2>

      <form onSubmit={handleSubmit}>
        <input
          placeholder="Restaurant name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />

        <input
          placeholder="Address"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          required
        />

        <input
          placeholder="Phone"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          required
        />

        <button type="submit">Add</button>
      </form>

      {message && <p>{message}</p>}
    </div>
  );
}

export default AdminAddRestaurant;
