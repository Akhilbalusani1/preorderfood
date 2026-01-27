import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { apiService } from "../api/apiClient";
import { useAuth } from "../auth/AuthContext";

function AddMenuItem() {
  const { restaurantId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [message, setMessage] = useState("");

  // Optional frontend guard
  if (!user || !["admin", "restaurant"].includes(user.role)) {
    return <p>Access denied</p>;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage("");

    try {
      await apiService.createMenuItem(restaurantId, {
        name,
        price: Number(price),
      });

      setMessage("Menu item added successfully");
      setName("");
      setPrice("");

      // Optional: go back after success
      // navigate(`/restaurants/${restaurantId}`);
    } catch (error) {
      setMessage(error.message);
    }
  };

  return (
    <div>
      <h2>Add Menu Item</h2>

      <form onSubmit={handleSubmit}>
        <input
          placeholder="Item name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />

        <input
          type="number"
          placeholder="Price"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          required
        />

        <button type="submit">Add Item</button>
      </form>

      {message && <p>{message}</p>}
    </div>
  );
}

export default AddMenuItem;
